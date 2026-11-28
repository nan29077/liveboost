import { randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { clickTargetPerSlot, findOffer, plans, platforms } from "./catalog";
import { BillingError, confirmCharge, createCharge, expireStalePayments, failCharge, paymentFromRow, refundCharge, rejectRefundRequest, requestRefund } from "./billing";
import { db, nowIso, transaction } from "./db";
import { localMedia } from "./media";
import { gateway, paymentMethodLabel } from "./payments";
import { wallet, WalletError, walletSummary } from "./wallet";
import type { AdminData, Billing, Campaign, LedgerEntry, Role, SellerSummary, Status, Workspace } from "./workspace";

export type Account = NonNullable<Workspace["user"]> & { id: string };
type CampaignRow = Campaign & { membershipId: string | null; ownerId: string };
type MembershipRow = NonNullable<Workspace["membership"]> & { id: string };
type Input = Record<string, unknown>;

export class WorkspaceError extends Error {
  constructor(message: string, public readonly status = 400) { super(message); }
}

// 테스트 계정. 비밀번호 없이 로그인 화면의 버튼으로만 들어갈 수 있다(개발 모드 전용).
export const testToolsEnabled = () => process.env.NODE_ENV !== "production" || process.env.LIVEBOOST_TEST_TOOLS === "true";
const demoSellerId = "demo-seller";
const demoAdmin: Account = { id: "demo-admin", role: "admin", name: "테스트 최고관리자", email: "admin@liveboost.test", platforms: [], otherPlatform: "", demo: true };

function ensureDemoSeller() {
  db().prepare(`INSERT INTO sellers (id,email,name,passwordHash,salt,platforms,otherPlatform,createdAt) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`)
    .run(demoSellerId, "seller@liveboost.test", "테스트 라이브셀러", "", "", JSON.stringify(["그립 (Grip)", "네이버 쇼핑라이브", "유튜브 (YouTube)"]), "", nowIso());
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
  return { id: String(row.id), name: String(row.name), email: String(row.email), role: "seller", platforms: JSON.parse(String(row.platforms)), otherPlatform: String(row.otherPlatform), demo: row.id === demoSellerId };
}

export function demoAccount(role: Role): Account {
  if (!testToolsEnabled()) throw new WorkspaceError("테스트 계정은 개발 모드에서만 사용할 수 있어요.", 403);
  if (role === "admin") return demoAdmin;
  ensureDemoSeller();
  return sellerFromRow(db().prepare("SELECT * FROM sellers WHERE id = ?").get(demoSellerId)!);
}

export function sessionAccount(token?: string): Account | null {
  if (!token) return null;
  const session = db().prepare("SELECT accountId FROM sessions WHERE token = ? AND expiresAt > ?").get(token, nowIso());
  if (!session) return null;
  if (session.accountId === demoAdmin.id) return testToolsEnabled() ? demoAdmin : null;
  const row = db().prepare("SELECT * FROM sellers WHERE id = ?").get(String(session.accountId));
  return row ? sellerFromRow(row) : null;
}

const campaignFields = "c.id,c.ownerId,c.title,c.platform,c.channelUrl,c.startsAt,c.notes,c.offerName,c.price,c.clickTarget,c.slots,c.status,c.billing,c.chargedAmount,c.createdAt,c.adminMemo,c.providerReference,c.clicks,c.visits,c.orders,c.revenue,c.membershipId";

function currentMembership(ownerId: string) {
  return db().prepare("SELECT id,name,slots,remaining,expiresAt FROM memberships WHERE ownerId = ? AND expiresAt > ? ORDER BY expiresAt DESC LIMIT 1")
    .get(ownerId, nowIso()) as MembershipRow | undefined;
}

function publicCampaign(row: CampaignRow, admin: boolean): Campaign {
  const { membershipId: _membership, ownerId, ...campaign } = row;
  return admin ? { ...campaign, ownerId } : { ...campaign, providerReference: null };
}

export function getWorkspace(account: Account | null): Workspace {
  const testTools = testToolsEnabled();
  if (!account) return { user: null, campaigns: [], membership: null, wallet: null, payments: [], ledger: [], admin: null, testTools };
  expireStalePayments();
  const { id, ...user } = account;
  if (user.role === "admin") return { user, campaigns: [], membership: null, wallet: null, payments: [], ledger: [], admin: adminData(), testTools };
  const membership = currentMembership(id);
  const campaigns = db().prepare(`SELECT ${campaignFields} FROM campaigns c WHERE c.ownerId = ? ORDER BY c.startsAt DESC`).all(id) as unknown as CampaignRow[];
  const payments = db().prepare("SELECT * FROM payments WHERE ownerId = ? ORDER BY requestedAt DESC LIMIT 50").all(id).map(paymentFromRow)
    .map(({ paymentKey, ...payment }) => ({ ...payment, paymentKey: payment.status === "waiting_deposit" && testTools ? paymentKey : null }));
  const ledger = db().prepare("SELECT * FROM ledger WHERE ownerId = ? ORDER BY createdAt DESC LIMIT 100").all(id) as unknown as LedgerEntry[];
  return {
    user,
    campaigns: campaigns.map((row) => publicCampaign(row, false)),
    membership: membership ? { name: membership.name, slots: membership.slots, remaining: membership.remaining, expiresAt: membership.expiresAt } : null,
    wallet: walletSummary(id),
    payments,
    ledger,
    admin: null,
    testTools,
  };
}

function adminData(): AdminData {
  const now = Date.now();
  const since7 = new Date(now - 7 * 86400000).toISOString();
  const since30 = new Date(now - 30 * 86400000).toISOString();
  const one = (sql: string, ...params: string[]) => Number(Object.values(db().prepare(sql).get(...params) ?? { v: 0 })[0] ?? 0);
  const sellers = db().prepare(`SELECT s.id, s.name, s.email, s.platforms, s.createdAt,
      COALESCE(w.balance, 0) AS balance, COALESCE(w.held, 0) AS held,
      (SELECT COALESCE(SUM(amount), 0) FROM ledger l WHERE l.ownerId = s.id AND l.type = 'charge') AS charged,
      (SELECT COALESCE(SUM(amount), 0) FROM ledger l WHERE l.ownerId = s.id AND l.type IN ('capture','purchase')) AS spent,
      (SELECT COUNT(*) FROM campaigns c WHERE c.ownerId = s.id) AS campaigns,
      (SELECT COUNT(*) FROM campaigns c WHERE c.ownerId = s.id AND c.status IN ('requested','approved','scheduled','live')) AS activeCampaigns,
      (SELECT m.name FROM memberships m WHERE m.ownerId = s.id AND m.expiresAt > ? ORDER BY m.expiresAt DESC LIMIT 1) AS membership
    FROM sellers s LEFT JOIN wallets w ON w.ownerId = s.id ORDER BY s.createdAt DESC`).all(nowIso())
    .map((row) => ({ ...row, platforms: JSON.parse(String(row.platforms)), demo: row.id === demoSellerId }) as unknown as SellerSummary);
  const payments = db().prepare("SELECT p.*, s.name AS sellerName FROM payments p LEFT JOIN sellers s ON s.id = p.ownerId ORDER BY p.requestedAt DESC LIMIT 200").all().map(paymentFromRow);
  const ledger = db().prepare("SELECT l.*, s.name AS sellerName FROM ledger l LEFT JOIN sellers s ON s.id = l.ownerId ORDER BY l.createdAt DESC LIMIT 300").all() as unknown as LedgerEntry[];
  const campaigns = (db().prepare(`SELECT ${campaignFields}, s.name AS sellerName FROM campaigns c LEFT JOIN sellers s ON s.id = c.ownerId ORDER BY CASE c.status WHEN 'requested' THEN 0 WHEN 'approved' THEN 1 WHEN 'scheduled' THEN 2 WHEN 'live' THEN 3 ELSE 4 END, c.startsAt`).all() as unknown as CampaignRow[])
    .map((row) => publicCampaign(row, true));
  const daily = Array.from({ length: 14 }, (_, index) => {
    const day = new Date(now + 9 * 3600000 - (13 - index) * 86400000).toISOString().slice(0, 10);
    return { date: day, charged: 0, spent: 0 };
  });
  const rows = db().prepare(`SELECT substr(datetime(createdAt, '+9 hours'), 1, 10) AS day,
      SUM(CASE WHEN type = 'charge' THEN amount ELSE 0 END) AS charged,
      SUM(CASE WHEN type IN ('capture','purchase') THEN amount ELSE 0 END) AS spent
    FROM ledger WHERE createdAt >= ? GROUP BY day`).all(new Date(now - 15 * 86400000).toISOString()) as { day: string; charged: number; spent: number }[];
  for (const row of rows) {
    const target = daily.find(({ date }) => date === row.day);
    if (target) { target.charged = row.charged; target.spent = row.spent; }
  }
  const pg = gateway();
  return {
    stats: {
      sellers: sellers.length,
      newSellers7d: sellers.filter(({ createdAt }) => createdAt >= since7).length,
      charged: one("SELECT COALESCE(SUM(amount),0) FROM ledger WHERE type = 'charge'"),
      charged30d: one("SELECT COALESCE(SUM(amount),0) FROM ledger WHERE type = 'charge' AND createdAt >= ?", since30),
      spent: one("SELECT COALESCE(SUM(amount),0) FROM ledger WHERE type IN ('capture','purchase')"),
      liability: one("SELECT COALESCE(SUM(balance + held),0) FROM wallets"),
      held: one("SELECT COALESCE(SUM(held),0) FROM wallets"),
      refunded: one("SELECT COALESCE(SUM(refundedAmount),0) FROM payments"),
      pendingReview: campaigns.filter(({ status }) => status === "requested").length,
      live: campaigns.filter(({ status }) => status === "live").length,
      refundRequests: payments.filter(({ refundRequestedAt }) => refundRequestedAt).length,
      waitingDeposit: payments.filter(({ status }) => status === "waiting_deposit").length,
    },
    daily,
    sellers,
    payments,
    ledger,
    campaigns,
    gateway: { id: pg.id, name: pg.displayName, testMode: pg.testMode, methods: pg.supportedMethods.map((method) => paymentMethodLabel[method]) },
    media: { id: "mock", name: "모의 매체 예약 (버즈빌 연동 전)", testMode: true },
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
  const result = db().prepare("INSERT INTO sellers (id,email,name,passwordHash,salt,platforms,otherPlatform,createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING")
    .run(id, email, name, passwordHash, salt, JSON.stringify(uniquePlatforms), otherPlatform, nowIso());
  if (!result.changes) throw new WorkspaceError("이미 가입한 이메일이에요. 로그인해 주세요.", 409);
  return { id, name, email, platforms: uniquePlatforms, otherPlatform, role: "seller", demo: false } as Account;
}

export async function authenticateSeller(input: Input) {
  const email = emailFrom(input);
  const password = passwordFrom(input);
  const row = db().prepare("SELECT * FROM sellers WHERE email = ?").get(email);
  const candidate = await hashPassword(password, String(row?.salt || "liveboost-local-unknown-account"));
  const stored = Buffer.from(String(row?.passwordHash ?? ""), "hex");
  if (!row || stored.length !== candidate.length || !timingSafeEqual(candidate, stored)) {
    throw new WorkspaceError("이메일 또는 비밀번호를 확인해 주세요.", 401);
  }
  return sellerFromRow(row);
}

function clean(input: Input, field: string, maxLength: number) {
  const raw = input[field];
  if (typeof raw !== "string" || raw.length > maxLength) throw new WorkspaceError("입력 값을 확인해 주세요.");
  return raw.trim();
}

function requireRole(actual: Role, expected: Role) {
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

function createCampaign(input: Input, owner: Account) {
  const ownerId = owner.id;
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

    const id = randomUUID();
    let membership: MembershipRow | undefined;
    let slots = 0;
    let billing: Billing = "none";
    let charged = 0;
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
    } else if (offer && offer.price !== null) {
      // 정가 상품: 신청과 동시에 충전금에서 광고비를 예치한다.
      wallet.hold(ownerId, offer.price, { refType: "campaign", refId: id, memo: `${offer.name} · ${title}`, actor: owner.name });
      billing = "held";
      charged = offer.price;
    } else {
      billing = "unpaid"; // 견적 상품: 관리자가 금액을 정한 뒤 셀러가 충전금으로 결제
    }
    db().prepare(`
      INSERT INTO campaigns (id,ownerId,requestKey,title,platform,channelUrl,startsAt,notes,offerName,price,clickTarget,slots,membershipId,status,billing,chargedAmount,createdAt)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'requested',?,?,?)
    `).run(id, ownerId, requestKey, title, otherPlatform || platform, channelUrl, startsAt, notes, offer?.name ?? "멤버십 슬롯",
      offer ? offer.price : 0, slots ? slots * clickTargetPerSlot : offer?.clicks ?? null, slots, membership?.id ?? null, billing, charged, nowIso());
  });
}

function buyMembership(input: Input, owner: Account) {
  const plan = plans.find(({ id }) => id === input.planId);
  if (!plan) throw new WorkspaceError("멤버십을 선택해 주세요.");
  transaction(() => {
    if (currentMembership(owner.id)) throw new WorkspaceError("이용 중인 멤버십이 있어요. 만료 후 다시 구매할 수 있어요.", 409);
    const id = randomUUID();
    wallet.purchase(owner.id, plan.price, { refType: "membership", refId: id, memo: `${plan.name} 멤버십 30일`, actor: owner.name });
    const expires = new Date(Date.now() + 30 * 86400000).toISOString();
    db().prepare("INSERT INTO memberships (id,ownerId,name,slots,remaining,expiresAt,price,createdAt) VALUES (?,?,?,?,?,?,?,?)")
      .run(id, owner.id, plan.name, plan.slots, plan.slots, expires, plan.price, nowIso());
  });
}

const transitions: Partial<Record<Status, Status[]>> = {
  requested: ["approved", "rejected"],
  approved: ["scheduled", "cancelled"],
  scheduled: ["live", "cancelled"],
  live: ["completed"],
};

function findCampaign(id: string, ownerId?: string) {
  const campaign = db().prepare(`SELECT ${campaignFields} FROM campaigns c WHERE c.id = ?`).get(id) as CampaignRow | undefined;
  if (!campaign || (ownerId && campaign.ownerId !== ownerId)) throw new WorkspaceError("신청을 찾을 수 없어요.", 404);
  return campaign;
}

function releaseCampaign(campaign: CampaignRow, actor: string, reason: string) {
  if (campaign.billing === "held" && campaign.chargedAmount > 0) {
    wallet.release(campaign.ownerId, campaign.chargedAmount, { refType: "campaign", refId: campaign.id, memo: `${reason} · ${campaign.title}`, actor });
    db().prepare("UPDATE campaigns SET billing = 'released' WHERE id = ?").run(campaign.id);
  }
  if (campaign.membershipId && campaign.slots) {
    db().prepare("UPDATE memberships SET remaining = MIN(slots, remaining + ?) WHERE id = ?").run(campaign.slots, campaign.membershipId);
  }
}

function changeStatus(input: Input, account: Account) {
  const id = clean(input, "id", 64);
  const next = clean(input, "status", 32) as Status;
  const memo = typeof input.memo === "string" ? input.memo.trim().slice(0, 300) : "";
  transaction(() => {
    const campaign = findCampaign(id, account.role === "seller" ? account.id : undefined);
    const allowed = account.role === "seller"
      ? next === "cancelled" && (campaign.status === "requested" || campaign.status === "approved")
      : transitions[campaign.status]?.includes(next);
    if (!allowed) throw new WorkspaceError("현재 신청 상태에서 선택할 수 없는 작업이에요.", 409);

    if (next === "rejected" || next === "cancelled") {
      releaseCampaign(campaign, account.name, next === "rejected" ? "반려로 예치금 반환" : "취소로 예치금 반환");
    }
    if (next === "approved" && campaign.billing === "unpaid") {
      const price = input.price;
      if (typeof price !== "number" || !Number.isSafeInteger(price) || price < 1000 || price > 100000000) {
        throw new WorkspaceError("견적 상품은 승인할 때 광고비(1,000원 이상)를 입력해 주세요.");
      }
      db().prepare("UPDATE campaigns SET price = ? WHERE id = ?").run(price, id);
    }
    if (next === "scheduled") {
      if (campaign.billing === "unpaid") throw new WorkspaceError("셀러가 견적 광고비를 결제한 뒤 예약할 수 있어요.", 409);
      const { reference } = localMedia.reserve(id);
      db().prepare("UPDATE campaigns SET providerReference = ? WHERE id = ?").run(reference, id);
    }
    if (next === "live" && campaign.billing === "held") {
      // 집행 시작 시점에 예치금을 실제 광고비로 확정 차감
      wallet.capture(campaign.ownerId, campaign.chargedAmount, { refType: "campaign", refId: id, memo: `광고 집행 시작 · ${campaign.title}`, actor: account.name });
      db().prepare("UPDATE campaigns SET billing = 'captured' WHERE id = ?").run(id);
    }
    db().prepare("UPDATE campaigns SET status = ?, adminMemo = CASE WHEN ? <> '' THEN ? ELSE adminMemo END WHERE id = ?").run(next, memo, memo, id);
  });
}

function payQuote(input: Input, account: Account) {
  const id = clean(input, "id", 64);
  transaction(() => {
    const campaign = findCampaign(id, account.id);
    if (campaign.status !== "approved" || campaign.billing !== "unpaid" || !campaign.price) throw new WorkspaceError("결제할 견적이 없어요.", 409);
    wallet.hold(account.id, campaign.price, { refType: "campaign", refId: id, memo: `견적 광고비 · ${campaign.title}`, actor: account.name });
    db().prepare("UPDATE campaigns SET billing = 'held', chargedAmount = ? WHERE id = ?").run(campaign.price, id);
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
  const result = db().prepare("UPDATE campaigns SET clicks = ?, visits = ?, orders = ?, revenue = ? WHERE id = ? AND status IN ('live','completed')")
    .run(clicks, visits, orders, revenue, id);
  if (!result.changes) throw new WorkspaceError("집행 중이거나 완료된 광고의 성과를 등록할 수 있어요.", 409);
}

function adjustWallet(input: Input, account: Account) {
  const sellerId = clean(input, "sellerId", 64);
  const amount = input.amount;
  const memo = clean(input, "memo", 200);
  if (!memo) throw new WorkspaceError("지급·차감 사유를 입력해 주세요.");
  if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount === 0 || Math.abs(amount) > 10000000) {
    throw new WorkspaceError("금액을 확인해 주세요. (최대 1,000만 원)");
  }
  if (!db().prepare("SELECT id FROM sellers WHERE id = ?").get(sellerId)) throw new WorkspaceError("셀러를 찾을 수 없어요.", 404);
  transaction(() => {
    const ref = { refType: "admin" as const, refId: randomUUID(), memo, actor: account.name };
    if (amount > 0) wallet.adjustCredit(sellerId, amount, ref);
    else wallet.adjustDebit(sellerId, -amount, ref);
  });
}

/** 결과: 결제창 정보 등 화면에 따로 돌려줄 값 */
export async function updateWorkspace(account: Account, input: Input): Promise<Record<string, unknown> | void> {
  try {
    switch (input.action) {
      case "createCampaign": requireRole(account.role, "seller"); return createCampaign(input, account);
      case "buyMembership": requireRole(account.role, "seller"); return buyMembership(input, account);
      case "payQuote": requireRole(account.role, "seller"); return payQuote(input, account);
      case "createCharge": requireRole(account.role, "seller"); return await createCharge(account, input);
      case "confirmCharge": requireRole(account.role, "seller"); return { chargeStatus: await confirmCharge(account, input) };
      case "failCharge": requireRole(account.role, "seller"); return failCharge(account, input);
      case "requestRefund": requireRole(account.role, "seller"); return requestRefund(account, input);
      case "changeStatus": return changeStatus(input, account);
      case "saveMetrics": requireRole(account.role, "admin"); return saveMetrics(input);
      case "adjustWallet": requireRole(account.role, "admin"); return adjustWallet(input, account);
      case "refundCharge": requireRole(account.role, "admin"); return await refundCharge(account.name, input);
      case "rejectRefund": requireRole(account.role, "admin"); return rejectRefundRequest(account.name, input);
      default: throw new WorkspaceError("지원하지 않는 작업이에요.");
    }
  } catch (error) {
    if (error instanceof WalletError || error instanceof BillingError) throw new WorkspaceError(error.message, error.status);
    throw error;
  }
}
