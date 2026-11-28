import { randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { clickTargetPerSlot, findOffer, plans, platforms } from "./catalog";
import { localMedia } from "./media";
import type { Campaign, Role, Status, Workspace } from "./workspace";

type Account = NonNullable<Workspace["user"]> & { id: string };
const demoOperator: Account = { id: "demo-operator", role: "operator", name: "로컬 운영자", platforms: [], otherPlatform: "" };
const demoSeller: Account = { id: "demo-seller", role: "seller", name: "체험 셀러", platforms: [], otherPlatform: "" };

type CampaignRow = Campaign & { membershipId: string | null };
type MembershipRow = NonNullable<Workspace["membership"]> & { id: string };
type Input = Record<string, unknown>;

export class WorkspaceError extends Error {
  constructor(message: string, public readonly status = 400) { super(message); }
}

const local = globalThis as typeof globalThis & { liveboostDb?: DatabaseSync };

function db() {
  if (local.liveboostDb) return local.liveboostDb;
  const directory = process.env.LIVEBOOST_DATA_DIR || join(process.cwd(), ".data");
  mkdirSync(directory, { recursive: true });
  const connection = new DatabaseSync(join(directory, "liveboost.sqlite"));
  connection.exec(`
    PRAGMA busy_timeout = 3000;
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS sellers (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
      passwordHash TEXT NOT NULL, salt TEXT NOT NULL, platforms TEXT NOT NULL, otherPlatform TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, accountId TEXT NOT NULL, expiresAt TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS memberships (
      id TEXT PRIMARY KEY, ownerId TEXT NOT NULL, name TEXT NOT NULL, slots INTEGER NOT NULL,
      remaining INTEGER NOT NULL CHECK (remaining BETWEEN 0 AND slots), expiresAt TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS campaigns (
      id TEXT PRIMARY KEY, ownerId TEXT NOT NULL, requestKey TEXT NOT NULL, title TEXT NOT NULL, platform TEXT NOT NULL,
      channelUrl TEXT NOT NULL, startsAt TEXT NOT NULL, notes TEXT NOT NULL, offerName TEXT NOT NULL,
      price INTEGER, clickTarget INTEGER, slots INTEGER NOT NULL, membershipId TEXT REFERENCES memberships(id),
      status TEXT NOT NULL, providerReference TEXT, clicks INTEGER, visits INTEGER, orders INTEGER, revenue INTEGER,
      UNIQUE (ownerId, requestKey)
    );
  `);
  local.liveboostDb = connection;
  return connection;
}

function transaction<T>(run: () => T) {
  const connection = db();
  connection.exec("BEGIN IMMEDIATE");
  try {
    const result = run();
    connection.exec("COMMIT");
    return result;
  } catch (error) {
    connection.exec("ROLLBACK");
    throw error;
  }
}

export function signIn(accountId: string, previous?: string) {
  return transaction(() => {
    const now = new Date();
    const token = randomUUID();
    const expiresAt = new Date(now.getTime() + 8 * 60 * 60 * 1000);
    db().prepare("DELETE FROM sessions WHERE expiresAt <= ? OR token = ?").run(now.toISOString(), previous ?? "");
    db().prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(token, accountId, expiresAt.toISOString());
    return { token, expiresAt };
  });
}

export function signOut(token?: string) {
  if (token) db().prepare("DELETE FROM sessions WHERE token = ?").run(token);
}

function sellerFromRow(row: Record<string, unknown>): Account {
  return { id: String(row.id), name: String(row.name), role: "seller", platforms: JSON.parse(String(row.platforms)), otherPlatform: String(row.otherPlatform) };
}

export function demoAccount(role: Role) {
  return role === "operator" ? demoOperator : demoSeller;
}

export function sessionAccount(token?: string): Account | null {
  if (!token) return null;
  const session = db().prepare("SELECT accountId FROM sessions WHERE token = ? AND expiresAt > ?").get(token, new Date().toISOString());
  if (!session) return null;
  if (session.accountId === demoSeller.id) return demoSeller;
  if (session.accountId === demoOperator.id) return demoOperator;
  const row = db().prepare("SELECT id,name,platforms,otherPlatform FROM sellers WHERE id = ?").get(session.accountId);
  return row ? sellerFromRow(row) : null;
}

const campaignFields = "id,title,platform,channelUrl,startsAt,notes,offerName,price,clickTarget,slots,status,clicks,visits,orders,revenue";

function currentMembership(ownerId: string) {
  return db().prepare("SELECT id,name,slots,remaining,expiresAt FROM memberships WHERE ownerId = ? AND expiresAt > ? ORDER BY expiresAt DESC LIMIT 1")
    .get(ownerId, new Date().toISOString()) as MembershipRow | undefined;
}

export function getWorkspace(account: Account | null): Workspace {
  if (!account) return { user: null, campaigns: [], membership: null };
  const { id, ...user } = account;
  const membership = user.role === "seller" ? currentMembership(id) : undefined;
  const campaigns = user.role === "operator"
    ? db().prepare(`SELECT ${campaignFields} FROM campaigns WHERE ownerId = ? ORDER BY startsAt DESC`).all(demoSeller.id)
    : db().prepare(`SELECT ${campaignFields} FROM campaigns WHERE ownerId = ? ORDER BY startsAt DESC`).all(id);
  return {
    user,
    campaigns: campaigns as unknown as Campaign[],
    membership: membership ? { name: membership.name, slots: membership.slots, remaining: membership.remaining, expiresAt: membership.expiresAt } : null,
  };
}

function emailFrom(input: Input) {
  const email = clean(input, "email", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new WorkspaceError("이메일 주소를 확인해 주세요.");
  return email;
}

function hashPassword(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, (error, key) => error ? reject(error) : resolve(key));
  });
}

function passwordFrom(input: Input) {
  const password = input.password;
  if (typeof password !== "string" || password.length < 10 || password.length > 128) {
    throw new WorkspaceError("비밀번호는 10자 이상 128자 이하로 입력해 주세요.");
  }
  return password;
}

export async function registerSeller(input: Input) {
  const name = clean(input, "name", 80);
  const email = emailFrom(input);
  const password = passwordFrom(input);
  const selected = input.platforms;
  if (!name) throw new WorkspaceError("셀러 이름을 입력해 주세요.");
  if (!Array.isArray(selected) || !selected.length || selected.length > platforms.length ||
      selected.some((platform) => typeof platform !== "string" || !platforms.includes(platform))) {
    throw new WorkspaceError("방송 플랫폼을 하나 이상 선택해 주세요.");
  }
  const otherPlatform = selected.includes("기타") ? clean(input, "otherPlatform", 100) : "";
  if (selected.includes("기타") && !otherPlatform) throw new WorkspaceError("기타 플랫폼 이름을 입력해 주세요.");
  const salt = randomBytes(16).toString("hex");
  const passwordHash = (await hashPassword(password, salt)).toString("hex");
  const id = randomUUID();
  const uniquePlatforms = [...new Set<string>(selected)];
  const result = db().prepare("INSERT INTO sellers VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING")
    .run(id, email, name, passwordHash, salt, JSON.stringify(uniquePlatforms), otherPlatform);
  if (!result.changes) throw new WorkspaceError("이미 가입한 이메일이에요. 로그인해 주세요.", 409);
  return { id, name, platforms: uniquePlatforms, otherPlatform, role: "seller" } as const;
}

export async function authenticateSeller(input: Input) {
  const email = emailFrom(input);
  const password = passwordFrom(input);
  const row = db().prepare("SELECT id,name,platforms,otherPlatform,passwordHash,salt FROM sellers WHERE email = ?").get(email);
  const candidate = await hashPassword(password, String(row?.salt ?? "liveboost-local-unknown-account"));
  if (!row || !timingSafeEqual(candidate, Buffer.from(String(row.passwordHash), "hex"))) {
    throw new WorkspaceError("이메일 또는 비밀번호를 확인해 주세요.", 401);
  }
  return sellerFromRow(row);
}

function clean(input: Input, field: string, maxLength: number) {
  const raw = input[field];
  if (typeof raw !== "string" || raw.length > maxLength) throw new WorkspaceError("입력 값을 확인해 주세요.");
  return raw.trim();
}

function requireRole(actual: Role | null, expected: Role) {
  if (!actual) throw new WorkspaceError("체험 계정으로 먼저 시작해 주세요.", 401);
  if (actual !== expected) throw new WorkspaceError("이 작업을 실행할 권한이 없어요.", 403);
}

function startTime(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new WorkspaceError("방송 일시를 선택해 주세요.");
  const date = new Date(`${value}:00+09:00`);
  if (!Number.isFinite(date.getTime()) || new Date(date.getTime() + 9 * 3600000).toISOString().slice(0, 16) !== value) {
    throw new WorkspaceError("올바른 방송 일시를 입력해 주세요.");
  }
  if (date.getTime() <= Date.now()) throw new WorkspaceError("현재 이후의 방송 일시를 선택해 주세요.");
  return date.toISOString();
}

function submittedUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch {}
  throw new WorkspaceError("https://로 시작하는 방송 또는 쇼핑 URL을 입력해 주세요.");
}

function createCampaign(input: Input, ownerId: string) {
  const requestKey = clean(input, "requestKey", 64);
  if (!/^[0-9a-f-]{36}$/.test(requestKey)) throw new WorkspaceError("신청서를 다시 열어 주세요.");
  transaction(() => {
    if (db().prepare("SELECT id FROM campaigns WHERE ownerId = ? AND requestKey = ?").get(ownerId, requestKey)) return;
    const title = clean(input, "title", 100);
    const platform = clean(input, "platform", 40);
    const notes = clean(input, "notes", 1000);
    if (!title || !platforms.includes(platform)) throw new WorkspaceError("방송 이름과 플랫폼을 확인해 주세요.");
    const otherPlatform = platform === "기타" ? clean(input, "otherPlatform", 100) : "";
    if (platform === "기타" && !otherPlatform) throw new WorkspaceError("기타 플랫폼 이름을 입력해 주세요.");
    const startsAt = startTime(clean(input, "startsAt", 16));
    const channelUrl = submittedUrl(clean(input, "channelUrl", 2048));
    const offerId = clean(input, "offerId", 32);
    const offer = findOffer(offerId);
    if (!offer && offerId !== "membership") throw new WorkspaceError("광고 상품을 선택해 주세요.");

    let membership: MembershipRow | undefined;
    let slots = 0;
    if (offerId === "membership") {
      const count = input.slots;
      if (typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > 30) {
        throw new WorkspaceError("예약할 슬롯 수를 선택해 주세요.");
      }
      membership = currentMembership(ownerId);
      if (!membership || count > membership.remaining || startsAt >= membership.expiresAt) {
        throw new WorkspaceError("방송 일정의 멤버십 유효기간과 남은 슬롯을 확인해 주세요.", 409);
      }
      slots = count;
      db().prepare("UPDATE memberships SET remaining = remaining - ? WHERE id = ?").run(slots, membership.id);
    }
    db().prepare(`
      INSERT INTO campaigns (id,ownerId,requestKey,title,platform,channelUrl,startsAt,notes,offerName,price,clickTarget,slots,membershipId,status)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'requested')
    `).run(randomUUID(), ownerId, requestKey, title, otherPlatform || platform, channelUrl, startsAt, notes, offer?.name ?? "멤버십 슬롯",
      offer ? offer.price : 0, slots ? slots * clickTargetPerSlot : offer?.clicks ?? null, slots, membership?.id ?? null);
  });
}

function activateMembership(input: Input, ownerId: string) {
  const plan = plans.find(({ id }) => id === input.planId);
  if (!plan) throw new WorkspaceError("멤버십을 선택해 주세요.");
  transaction(() => {
    if (currentMembership(ownerId)) throw new WorkspaceError("이용 중인 체험 멤버십이 있어요.", 409);
    const expires = new Date(Date.now() + 30 * 86400000).toISOString();
    db().prepare("INSERT INTO memberships VALUES (?, ?, ?, ?, ?, ?)").run(randomUUID(), ownerId, plan.name, plan.slots, plan.slots, expires);
  });
}

const transitions: Partial<Record<Status, Status[]>> = {
  requested: ["approved", "rejected"],
  approved: ["scheduled", "cancelled"],
  scheduled: ["live", "cancelled"],
  live: ["completed"],
};

function changeStatus(input: Input, account: Account) {
  const id = clean(input, "id", 64);
  const next = clean(input, "status", 32) as Status;
  transaction(() => {
    const campaign = db().prepare(`SELECT ${campaignFields},membershipId FROM campaigns WHERE id = ? AND ownerId = ?`)
      .get(id, account.role === "operator" ? demoSeller.id : account.id) as CampaignRow | undefined;
    if (!campaign) throw new WorkspaceError("신청을 찾을 수 없어요.", 404);
    const allowed = account.role === "seller" ? campaign.status === "requested" && next === "cancelled" : transitions[campaign.status]?.includes(next);
    if (!allowed) throw new WorkspaceError("현재 신청 상태에서 선택할 수 없는 작업이에요.", 409);
    if ((next === "rejected" || next === "cancelled") && campaign.membershipId && campaign.slots) {
      db().prepare("UPDATE memberships SET remaining = remaining + ? WHERE id = ?").run(campaign.slots, campaign.membershipId);
    }
    if (next === "scheduled") {
      const { reference } = localMedia.reserve(id);
      db().prepare("UPDATE campaigns SET status = ?, providerReference = ? WHERE id = ?").run(next, reference, id);
    } else {
      db().prepare("UPDATE campaigns SET status = ? WHERE id = ?").run(next, id);
    }
  });
}

function saveMetrics(input: Input) {
  const id = clean(input, "id", 64);
  const metrics = ["clicks", "visits", "orders", "revenue"].map((field) => {
    const value = input[field];
    if (value === null) return null;
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
      throw new WorkspaceError("성과는 0 이상의 정수로 입력해 주세요.");
    }
    return value;
  });
  const [clicks, visits, orders, revenue] = metrics;
  const result = db().prepare("UPDATE campaigns SET clicks = ?, visits = ?, orders = ?, revenue = ? WHERE id = ? AND ownerId = ? AND status IN ('live','completed')")
    .run(clicks, visits, orders, revenue, id, demoSeller.id);
  if (!result.changes) throw new WorkspaceError("집행 중이거나 완료된 광고의 성과를 등록할 수 있어요.", 409);
}

export function updateWorkspace(account: Account, input: Input) {
  const { role, id } = account;
  switch (input.action) {
    case "createCampaign":
      requireRole(role, "seller");
      return createCampaign(input, id);
    case "activateMembership":
      requireRole(role, "seller");
      return activateMembership(input, id);
    case "changeStatus":
      return changeStatus(input, account);
    case "saveMetrics":
      requireRole(role, "operator");
      return saveMetrics(input);
    default:
      throw new WorkspaceError("지원하지 않는 작업이에요.");
  }
}
