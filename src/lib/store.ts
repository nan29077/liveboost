import { createHash, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { avatars, validAvatar } from "./avatars";
import { adTotal } from "./ad-products";
import { AdsError, adRule, saveAdApplication, validateAdApplication } from "./ad-store";
import { advanceDeliveries, deferCapture, deliveryCampaignMetrics } from "./ad-operations";
import { agencyAdUsage, enforceAgencyAdBudget, saveAgencyAdBudget } from "./agency-ad-budget";
import { clickTargetPerSlot, currentCatalog, platforms, won } from "./catalog";
import { catalogSettings, saveMediaTerms, saveOfferTermsAndPricing, saveSellerPrice, sellerPrices } from "./catalog-store";
import { BillingError, confirmCharge, createCharge, expireStalePayments, failCharge, paymentFromRow, refundCharge, rejectRefundRequest, requestRefund } from "./billing";
import { db, nowIso, transaction } from "./db";
import { fetchMediaTerms } from "./media";
import { gateway, paymentMethodLabel } from "./payments";
import { testToolsEnabled, usingPreviewData } from "./preview";
import { wallet, WalletError, walletSummary } from "./wallet";
import { agencyCommission, campaignNeedsAttention, emptyWorkspace, type AccountActivity, type AdminData, type AgencySeller, type AgencySummary, type Billing, type Campaign, type CampaignHistory, type Channel, type LedgerEntry, type Role, type SellerSummary, type SellerStatusEvent, type Status, type Workspace } from "./workspace";

export type Account = NonNullable<Workspace["user"]> & { id: string; agencyCode?: string; inviteKey?: string };
type CampaignRow = Omit<Campaign, "history"> & { membershipId: string | null; ownerId: string };
type MembershipRow = NonNullable<Workspace["membership"]> & { id: string };
type Input = Record<string, unknown>;

export class WorkspaceError extends Error {
  constructor(message: string, public readonly status = 400) { super(message); }
}

// 테스트 계정. 비밀번호 없이 로그인 화면의 버튼으로만 들어갈 수 있다(개발 모드 전용).
export { testToolsEnabled } from "./preview";
const demoSellerId = "demo-seller";
const demoAgencyId = "demo-agency";
const demoAgencySellerId = "demo-agency-seller";
const demoAdmin: Account = { id: "demo-admin", role: "admin", name: "테스트 최고관리자", email: "admin@liveboost.test", platforms: [], otherPlatform: "", demo: true };

function configuredAdmin() {
  if (usingPreviewData()) return null;
  const email = process.env.LIVEBOOST_ADMIN_EMAIL?.trim().toLowerCase();
  const credential = /^([a-f0-9]{32}):([a-f0-9]{128})$/.exec(process.env.LIVEBOOST_ADMIN_PASSWORD_HASH ?? "");
  if (!email || !credential) return null;
  const [, salt, passwordHash] = credential;
  const identity = createHash("sha256").update(`${email}:${salt}:${passwordHash}`).digest("hex");
  const account: Account = { id: `admin:${identity}`, role: "admin", name: "최고관리자", email, platforms: [], otherPlatform: "", demo: false };
  return { account, salt, passwordHash };
}

function ensureDemoSeller() {
  db().prepare(`INSERT INTO sellers (id,email,name,passwordHash,salt,platforms,otherPlatform,createdAt,avatar) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`)
    .run(demoSellerId, "seller@liveboost.test", "테스트 라이브셀러", "", "", JSON.stringify(["그립 (Grip)", "네이버 쇼핑라이브", "유튜브 (YouTube)"]), "", nowIso(), 1);
}

function ensureDemoAgency() {
  transaction(() => {
    db().prepare(`INSERT INTO sellers (id,email,name,passwordHash,salt,platforms,otherPlatform,createdAt,role,agencyCode,inviteKey,avatar)
      VALUES (?,?,?,'','','[]','',?,'agency',?,?,?) ON CONFLICT(id) DO NOTHING`)
      .run(demoAgencyId, "agency@liveboost.test", "테스트 에이전시", nowIso(), "DEMOAGENCY", randomUUID(), 9);
    db().prepare(`INSERT INTO sellers (id,email,name,passwordHash,salt,platforms,otherPlatform,createdAt,agencyId,avatar)
      VALUES (?,?,?,'','',?,'',?,?,?) ON CONFLICT(id) DO NOTHING`)
      .run(demoAgencySellerId, "agency-seller@liveboost.test", "테스트 소속 셀러", JSON.stringify(["그립 (Grip)"]), nowIso(), demoAgencyId, 17);
  });
}

// 세션 값은 쿠키에만 원문으로 두고 DB에는 해시만 저장한다(DB 파일이 유출돼도 로그인 상태를 가로챌 수 없게).
function sessionKey(token?: string) {
  return token ? createHash("sha256").update(`liveboost-session:${token}`).digest("hex") : "";
}

export function signIn(accountId: string, previous?: string) {
  return transaction(() => {
    if (!accountId.startsWith("admin:") && accountId !== demoAdmin.id &&
        !db().prepare("SELECT id FROM sellers WHERE id=? AND suspendedAt IS NULL").get(accountId)) {
      throw new WorkspaceError("계정 이용이 제한되어 있어요. 고객지원에 문의해 주세요.", 403);
    }
    const now = new Date();
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(now.getTime() + 8 * 60 * 60 * 1000);
    db().prepare("DELETE FROM sessions WHERE expiresAt <= ? OR token = ?").run(now.toISOString(), sessionKey(previous));
    db().prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(sessionKey(token), accountId, expiresAt.toISOString());
    return { token, expiresAt };
  });
}

export function signOut(token?: string) {
  if (token) db().prepare("DELETE FROM sessions WHERE token = ?").run(sessionKey(token));
}

function sellerFromRow(row: Record<string, unknown>): Account {
  const agencyId = typeof row.agencyId === "string" ? row.agencyId : null;
  const agency = agencyId ? db().prepare("SELECT name FROM sellers WHERE id=?").get(agencyId) : undefined;
  return {
    id: String(row.id), name: String(row.name), email: String(row.email), role: row.role === "agency" ? "agency" : "seller",
    platforms: JSON.parse(String(row.platforms)), otherPlatform: String(row.otherPlatform), avatar: Number(row.avatar),
    agencyId, agencyName: typeof agency?.name === "string" ? agency.name : null,
    agencyCode: typeof row.agencyCode === "string" ? row.agencyCode : undefined, inviteKey: typeof row.inviteKey === "string" ? row.inviteKey : undefined,
    demo: row.id === demoSellerId || row.id === demoAgencyId || row.id === demoAgencySellerId,
  };
}

export function demoAccount(role: Role): Account {
  if (!testToolsEnabled()) throw new WorkspaceError("테스트 계정은 개발 모드에서만 사용할 수 있어요.", 403);
  if (role === "admin") return demoAdmin;
  if (role === "agency") ensureDemoAgency();
  else ensureDemoSeller();
  return sellerFromRow(db().prepare("SELECT * FROM sellers WHERE id = ?").get(role === "agency" ? demoAgencyId : demoSellerId)!);
}

export function sessionAccount(token?: string): Account | null {
  if (!token || token.length > 200) return null;
  const session = db().prepare("SELECT accountId FROM sessions WHERE token = ? AND expiresAt > ?").get(sessionKey(token), nowIso());
  if (!session) return null;
  if (session.accountId === demoAdmin.id) return testToolsEnabled() ? demoAdmin : null;
  if ([demoSellerId, demoAgencyId, demoAgencySellerId].includes(String(session.accountId)) && !testToolsEnabled()) return null;
  if (String(session.accountId).startsWith("admin:")) {
    const configured = configuredAdmin()?.account;
    return configured?.id === session.accountId ? configured : null;
  }
  const row = db().prepare("SELECT * FROM sellers WHERE id = ? AND suspendedAt IS NULL").get(String(session.accountId));
  return row ? sellerFromRow(row) : null;
}

const campaignFields = "c.id,c.ownerId,c.payerId,c.title,c.platform,c.channelUrl,c.startsAt,c.notes,c.creativeUrl,c.offerName,c.price,c.clickTarget,c.slots,c.status,c.billing,c.chargedAmount,c.createdAt,c.adminMemo,c.providerReference,c.clicks,c.visits,c.orders,c.revenue,c.membershipId,c.quantity,c.unitCost,c.sellerUnitPrice,c.payerUnitPrice,c.mediaProvider";

function currentMembership(ownerId: string) {
  return db().prepare("SELECT id,name,slots,remaining,expiresAt FROM memberships WHERE ownerId = ? AND expiresAt > ? ORDER BY expiresAt DESC LIMIT 1")
    .get(ownerId, nowIso()) as MembershipRow | undefined;
}

function campaignsWithHistory(campaigns: CampaignRow[], scope: { role: Role; id: string } | null = null): Campaign[] {
  const fields = "h.id,h.campaignId,h.status,h.action,h.message,h.createdAt";
  const admin = !scope || scope.role === "admin";
  const query = !admin
    ? db().prepare(`SELECT ${fields} FROM campaign_history h JOIN campaigns c ON c.id=h.campaignId WHERE ${scope.role === "agency" ? "c.payerId" : "c.ownerId"}=? ORDER BY h.id DESC`).all(scope.id)
    : db().prepare(`SELECT ${fields},h.internalNote,h.actor FROM campaign_history h ORDER BY h.id DESC`).all();
  const history = Map.groupBy(query as unknown as (CampaignHistory & { campaignId: string })[], ({ campaignId }) => campaignId);
  const deliveryMetrics = !admin && scope ? deliveryCampaignMetrics(scope, testToolsEnabled()) : undefined;
  return campaigns.map(({ membershipId: _membership, ownerId, payerId, unitCost, mediaProvider, payerUnitPrice, ...campaign }) => {
    const entries = (history.get(campaign.id) ?? []).map(({ campaignId: _campaignId, ...entry }) => entry);
    const metrics = deliveryMetrics?.get(campaign.id);
    const publicMetrics = { clicks: metrics?.clicks ?? campaign.clicks, orders: metrics?.orders ?? campaign.orders, revenue: metrics?.revenue ?? campaign.revenue };
    if (admin) return { ...campaign, ownerId, payerId, unitCost, mediaProvider, payerUnitPrice, history: entries };
    if (scope.role === "agency") return { ...campaign, ...publicMetrics, ownerId, payerUnitPrice, providerReference: null, history: entries };
    return { ...campaign, ...publicMetrics, chargedAmount: payerId ? 0 : campaign.chargedAmount, billing: payerId ? "none" : campaign.billing, providerReference: null, history: entries };
  });
}

export function getWorkspace(account: Account | null): Workspace {
  const testTools = testToolsEnabled();
  const role = account?.role;
  const catalog = catalogSettings(role === "admin" || role === "agency" ? role : "public", role === "seller" ? account?.id : undefined);
  const base = { ...emptyWorkspace, catalog, testTools, checkoutAvailable: !usingPreviewData() && !account?.agencyId && (testTools || !gateway().testMode) };
  if (!account) return base;
  expireStalePayments();
  const { id, agencyCode, inviteKey, ...user } = account;
  if (user.role === "admin") return { ...base, user, admin: adminData() };
  const membership = currentMembership(id);
  const campaigns = role === "agency"
    ? db().prepare(`SELECT ${campaignFields},s.name AS sellerName FROM campaigns c JOIN sellers s ON s.id=c.ownerId WHERE c.payerId=? ORDER BY c.startsAt DESC`).all(id) as unknown as CampaignRow[]
    : db().prepare(`SELECT ${campaignFields} FROM campaigns c WHERE c.ownerId=? ORDER BY c.startsAt DESC`).all(id) as unknown as CampaignRow[];
  const payments = db().prepare(`SELECT * FROM payments WHERE ownerId=? AND
    (refundRequestedAt IS NOT NULL OR status='waiting_deposit' OR id IN (SELECT id FROM payments WHERE ownerId=? ORDER BY requestedAt DESC LIMIT 50))
    ORDER BY requestedAt DESC`).all(id, id).map(paymentFromRow)
    .map(({ paymentKey, ...payment }) => ({ ...payment, paymentKey: payment.status === "waiting_deposit" && testTools ? paymentKey : null }));
  const ledger = db().prepare("SELECT * FROM ledger WHERE ownerId = ? ORDER BY createdAt DESC, rowid DESC LIMIT 100").all(id) as unknown as LedgerEntry[];
  return {
    ...base,
    user,
    campaigns: campaignsWithHistory(campaigns, account),
    agency: role === "agency" ? { code: agencyCode!, inviteKey: inviteKey!, sellers: agencySellers(id) } : null,
    channels: db().prepare("SELECT id,name,platform,otherPlatform,url FROM seller_channels WHERE ownerId=? ORDER BY updatedAt DESC, id").all(id) as Channel[],
    membership: membership ? { name: membership.name, slots: membership.slots, remaining: membership.remaining, expiresAt: membership.expiresAt } : null,
    wallet: walletSummary(id),
    payments,
    ledger,
  };
}

function agencySellers(agencyId: string): AgencySeller[] {
  const usage = agencyAdUsage(agencyId);
  return db().prepare(`SELECT s.id,s.name,s.email,s.platforms,s.otherPlatform,s.avatar,s.suspendedAt,b.monthlyLimit AS monthlyAdBudget
    FROM sellers s LEFT JOIN agency_ad_budgets b ON b.agencyId=s.agencyId AND b.sellerId=s.id
    WHERE s.role='seller' AND s.agencyId=? ORDER BY s.createdAt DESC`)
    .all(agencyId).map((row) => ({ ...row, platforms: JSON.parse(String(row.platforms)), prices: sellerPrices(String(row.id)), monthAllocated: usage.get(String(row.id)) ?? 0 }) as AgencySeller);
}

export function accountActivity(account: Account | null, id: string): AccountActivity {
  if (account?.role !== "admin") throw new WorkspaceError("최고관리자 권한이 필요해요.", account ? 403 : 401);
  const member = db().prepare("SELECT role FROM sellers WHERE id=?").get(id);
  if (!member) throw new WorkspaceError("회원을 찾을 수 없어요.", 404);
  expireStalePayments();
  const property = member.role === "agency" ? "c.payerId" : "c.ownerId";
  const campaigns = db().prepare(`SELECT ${campaignFields},s.name AS sellerName,a.name AS agencyName FROM campaigns c
    JOIN sellers s ON s.id=c.ownerId LEFT JOIN sellers a ON a.id=c.payerId WHERE ${property}=? ORDER BY c.startsAt DESC`).all(id) as unknown as CampaignRow[];
  return {
    campaigns: campaignsWithHistory(campaigns), wallet: walletSummary(id),
    payments: db().prepare("SELECT * FROM payments WHERE ownerId=? ORDER BY requestedAt DESC").all(id).map(paymentFromRow),
    ledger: db().prepare("SELECT * FROM ledger WHERE ownerId=? ORDER BY createdAt DESC, rowid DESC").all(id) as unknown as LedgerEntry[],
  };
}

function adminData(): AdminData {
  const now = Date.now();
  const nowAt = new Date(now).toISOString();
  const since7 = new Date(now - 7 * 86400000).toISOString();
  const since30 = new Date(now - 30 * 86400000).toISOString();
  const one = (sql: string, ...params: string[]) => Number(Object.values(db().prepare(sql).get(...params) ?? { v: 0 })[0] ?? 0);
  const accessHistory = Map.groupBy(db().prepare("SELECT id,sellerId,action,reason,actor,createdAt FROM seller_status_history ORDER BY id DESC").all() as unknown as (SellerStatusEvent & { sellerId: string })[],
    ({ sellerId }) => sellerId);
  const sellers = db().prepare(`SELECT s.id, s.name, s.email, s.platforms, s.otherPlatform, s.createdAt, s.suspendedAt,s.avatar,s.agencyId,a.name AS agencyName,
      COALESCE(w.balance, 0) AS balance, COALESCE(w.held, 0) AS held,
      (SELECT COALESCE(SUM(amount), 0) FROM ledger l WHERE l.ownerId = s.id AND l.type = 'charge') AS charged,
      (SELECT COALESCE(SUM(amount), 0) FROM ledger l WHERE l.ownerId = s.id AND l.type IN ('capture','purchase')) AS spent,
      (SELECT COUNT(*) FROM campaigns c WHERE c.ownerId = s.id) AS campaigns,
      (SELECT COUNT(*) FROM campaigns c WHERE c.ownerId = s.id AND c.status IN ('requested','approved','scheduled','live')) AS activeCampaigns,
      (SELECT m.name FROM memberships m WHERE m.ownerId = s.id AND m.expiresAt > ? ORDER BY m.expiresAt DESC LIMIT 1) AS membership
    FROM sellers s LEFT JOIN wallets w ON w.ownerId = s.id LEFT JOIN sellers a ON a.id=s.agencyId WHERE s.role='seller' ORDER BY s.createdAt DESC`).all(nowIso())
    .map(({ otherPlatform, ...row }) => ({
      ...row,
      platforms: (JSON.parse(String(row.platforms)) as string[]).map((platform) => platform === "기타" ? String(otherPlatform) || platform : platform),
      demo: row.id === demoSellerId || row.id === demoAgencySellerId,
      prices: sellerPrices(String(row.id)),
      accessHistory: (accessHistory.get(String(row.id)) ?? []).map(({ sellerId: _sellerId, ...event }) => event),
    }) as unknown as SellerSummary);
  const payments = db().prepare("SELECT p.*, s.name AS sellerName, COALESCE(w.balance, 0) AS ownerBalance FROM payments p LEFT JOIN sellers s ON s.id = p.ownerId LEFT JOIN wallets w ON w.ownerId = p.ownerId ORDER BY p.requestedAt DESC LIMIT 200").all().map(paymentFromRow);
  const pendingPayments = db().prepare(`SELECT p.*, s.name AS sellerName, COALESCE(w.balance, 0) AS ownerBalance FROM payments p LEFT JOIN sellers s ON s.id = p.ownerId
    LEFT JOIN wallets w ON w.ownerId = p.ownerId
    WHERE p.refundRequestedAt IS NOT NULL OR p.status = 'waiting_deposit'
    ORDER BY COALESCE(p.refundRequestedAt, p.requestedAt) DESC`).all().map(paymentFromRow);
  const ledger = db().prepare("SELECT l.*, s.name AS sellerName FROM ledger l LEFT JOIN sellers s ON s.id = l.ownerId ORDER BY l.createdAt DESC, l.rowid DESC LIMIT 300").all() as unknown as LedgerEntry[];
  const campaigns = campaignsWithHistory(db().prepare(`SELECT ${campaignFields}, s.name AS sellerName,a.name AS agencyName FROM campaigns c LEFT JOIN sellers s ON s.id=c.ownerId LEFT JOIN sellers a ON a.id=c.payerId ORDER BY CASE c.status WHEN 'requested' THEN 0 WHEN 'approved' THEN 1 WHEN 'scheduled' THEN 2 WHEN 'live' THEN 3 ELSE 4 END, c.startsAt`).all() as unknown as CampaignRow[]);
  const agencies = db().prepare(`SELECT id,name,email,avatar,agencyCode AS code,createdAt,suspendedAt FROM sellers WHERE role='agency' ORDER BY createdAt DESC`).all().map((item) => {
    const id = String(item.id);
    const own = campaigns.filter(({ payerId }) => payerId === id);
    const wallet = walletSummary(id);
    return {
      ...item, accessHistory: (accessHistory.get(id) ?? []).map(({ sellerId: _sellerId, ...event }) => event),
      sellers: sellers.filter(({ agencyId }) => agencyId === id).length, balance: wallet.balance, held: wallet.held,
      charged: wallet.totalCharged, spent: wallet.totalSpent, campaigns: own.length, demo: id === demoAgencyId,
      activeCampaigns: own.filter(({ status }) => ["requested", "approved", "scheduled", "live"].includes(status)).length,
      grossCommission: own.filter(({ billing }) => billing === "captured").reduce((sum, campaign) => sum + agencyCommission(campaign), 0),
    } as AgencySummary;
  });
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
      refundRequests: pendingPayments.filter(({ refundRequestedAt }) => refundRequestedAt).length,
      waitingDeposit: pendingPayments.filter(({ status }) => status === "waiting_deposit").length,
      pendingInquiries: one("SELECT COUNT(*) FROM service_tickets WHERE status IN ('new','working')"),
      overdueCampaigns: campaigns.filter((campaign) => campaignNeedsAttention(campaign, nowAt)).length,
    },
    daily,
    sellers,
    agencies,
    payments,
    pendingPayments,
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

function passwordFrom(input: Input, field = "password") {
  const password = input[field];
  if (typeof password !== "string" || password.length < 10 || password.length > 128) {
    throw new WorkspaceError("비밀번호는 10자 이상 128자 이하로 입력해 주세요.");
  }
  return password;
}

function sellerProfile(input: Input) {
  const name = clean(input, "name", 80);
  const selected = input.platforms;
  if (!name) throw new WorkspaceError("셀러 이름을 입력해 주세요.");
  if (!Array.isArray(selected) || !selected.length || selected.length > platforms.length ||
      selected.some((platform) => typeof platform !== "string" || !platforms.includes(platform))) {
    throw new WorkspaceError("방송 플랫폼을 하나 이상 선택해 주세요.");
  }
  const otherPlatform = selected.includes("기타") ? clean(input, "otherPlatform", 100) : "";
  if (selected.includes("기타") && !otherPlatform) throw new WorkspaceError("기타 플랫폼 이름을 입력해 주세요.");
  return { name, platforms: [...new Set<string>(selected)], otherPlatform };
}

export async function registerSeller(input: Input) {
  return registerMember(input, "seller");
}

export function agencyInvitation(key: string) {
  if (!/^[a-f0-9-]{36}$/.test(key)) return null;
  const row = db().prepare("SELECT id,name,agencyCode AS code FROM sellers WHERE role='agency' AND inviteKey=? AND suspendedAt IS NULL").get(key);
  return row && (row.id !== demoAgencyId || testToolsEnabled()) ? { id: String(row.id), name: String(row.name), code: String(row.code) } : null;
}

export async function registerMember(input: Input, role: "seller" | "agency", registeringAgency?: Account) {
  const profile = role === "seller" ? sellerProfile(input) : { name: clean(input, "name", 80), platforms: [], otherPlatform: "" };
  if (!profile.name) throw new WorkspaceError("에이전시 이름을 입력해 주세요.");
  const email = emailFrom(input);
  const password = passwordFrom(input);
  if (configuredAdmin()?.account.email === email || email === demoAdmin.email || ["seller@liveboost.test", "agency@liveboost.test", "agency-seller@liveboost.test"].includes(email)) {
    throw new WorkspaceError("다른 이메일 주소로 가입해 주세요.", 409);
  }
  const salt = randomBytes(16).toString("hex");
  const passwordHash = (await hashPassword(password, salt)).toString("hex");
  const id = randomUUID();
  return transaction(() => {
    let agencyId: string | null = registeringAgency?.id ?? null;
    if (registeringAgency && !db().prepare("SELECT id FROM sellers WHERE id=? AND role='agency' AND suspendedAt IS NULL").get(registeringAgency.id)) {
      throw new WorkspaceError("이용 가능한 에이전시 계정으로 로그인해 주세요.", 403);
    }
    if (role === "seller" && !registeringAgency) {
      if (Object.hasOwn(input, "inviteKey")) {
        const invitation = agencyInvitation(clean(input, "inviteKey", 64));
        if (!invitation) throw new WorkspaceError("가입 링크를 확인해 주세요. 에이전시에게 새 링크를 요청할 수 있어요.");
        agencyId = invitation.id;
      } else {
        const code = clean({ agencyCode: input.agencyCode ?? "" }, "agencyCode", 32).toUpperCase();
        if (code) {
          const agency = db().prepare("SELECT id FROM sellers WHERE role='agency' AND agencyCode=? AND suspendedAt IS NULL").get(code);
          if (!agency || (agency.id === demoAgencyId && !testToolsEnabled())) throw new WorkspaceError("에이전시 코드를 확인해 주세요.");
          agencyId = String(agency.id);
        }
      }
    }
    const code = role === "agency" ? randomBytes(6).toString("hex").toUpperCase() : null;
    const key = role === "agency" ? randomUUID() : null;
    const result = db().prepare(`INSERT INTO sellers (id,email,name,passwordHash,salt,platforms,otherPlatform,createdAt,role,agencyId,agencyCode,inviteKey,avatar)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(email) DO NOTHING`)
      .run(id, email, profile.name, passwordHash, salt, JSON.stringify(profile.platforms), profile.otherPlatform, nowIso(), role, agencyId, code, key, randomInt(1, avatars.length + 1));
    if (!result.changes) throw new WorkspaceError("이미 가입한 이메일이에요. 로그인해 주세요.", 409);
    return sellerFromRow(db().prepare("SELECT * FROM sellers WHERE id=?").get(id)!);
  });
}

async function passwordMatches(password: string, salt: string, hash: string) {
  const candidate = await hashPassword(password, salt);
  const stored = Buffer.from(hash, "hex");
  return stored.length === candidate.length && timingSafeEqual(candidate, stored);
}

// 로그인 시도 제한: 같은 이메일로 15분 안에 5번 틀리면 15분 동안 로그인을 막는다(무차별 대입 방지).
const loginWindowMs = 15 * 60 * 1000;
const loginMaxFailures = 5;
const loginScope = globalThis as typeof globalThis & { liveboostLoginFailures?: Map<string, { count: number; firstAt: number; lockedUntil: number }> };
const loginFailures = loginScope.liveboostLoginFailures ??= new Map();

function assertLoginAllowed(email: string) {
  const now = Date.now();
  for (const [key, entry] of loginFailures) if (entry.lockedUntil <= now && entry.firstAt + loginWindowMs <= now) loginFailures.delete(key);
  const entry = loginFailures.get(email);
  if (entry && entry.lockedUntil > now) {
    const minutes = Math.ceil((entry.lockedUntil - now) / 60000);
    throw new WorkspaceError(`로그인 시도가 너무 많아요. ${minutes}분 뒤에 다시 시도해 주세요.`, 429);
  }
}

function recordLoginFailure(email: string) {
  const now = Date.now();
  const entry = loginFailures.get(email);
  const current = entry && entry.firstAt + loginWindowMs > now ? entry : { count: 0, firstAt: now, lockedUntil: 0 };
  current.count += 1;
  if (current.count >= loginMaxFailures) current.lockedUntil = now + loginWindowMs;
  loginFailures.set(email, current);
}

export async function authenticateAccount(input: Input) {
  const email = emailFrom(input);
  const password = passwordFrom(input);
  assertLoginAllowed(email);
  // 비밀번호 확인은 시간이 걸리므로 먼저 세어 둔다. 한꺼번에 몰린 시도도 5번까지만 확인하고, 성공하면 기록을 지운다.
  recordLoginFailure(email);
  const admin = configuredAdmin();
  if (admin?.account.email === email && await passwordMatches(password, admin.salt, admin.passwordHash)) {
    loginFailures.delete(email);
    return admin.account;
  }
  const row = db().prepare("SELECT * FROM sellers WHERE email = ?").get(email);
  if (!(await passwordMatches(password, String(row?.salt || "liveboost-local-unknown-account"), String(row?.passwordHash ?? ""))) || !row) {
    throw new WorkspaceError("이메일 또는 비밀번호를 확인해 주세요.", 401);
  }
  loginFailures.delete(email);
  if (row.suspendedAt) throw new WorkspaceError("계정 이용이 제한되어 있어요. 고객지원에 문의해 주세요.", 403);
  // 비밀번호 확인 중 제한되거나 비밀번호가 바뀐 계정에는 세션을 발급하지 않는다.
  if (!db().prepare("SELECT id FROM sellers WHERE id=? AND passwordHash=? AND suspendedAt IS NULL").get(String(row.id), String(row.passwordHash))) {
    throw new WorkspaceError("계정 정보가 변경됐어요. 다시 로그인해 주세요.", 409);
  }
  return sellerFromRow(row);
}

export async function changeSellerPassword(account: Account, input: Input, token?: string) {
  if (account.role === "admin") throw new WorkspaceError("관리자 비밀번호는 서버 설정에서 변경해 주세요.", 403);
  if (account.demo) throw new WorkspaceError("테스트 계정에는 비밀번호가 없어요.", 403);
  const current = passwordFrom(input, "currentPassword");
  const next = passwordFrom(input, "newPassword");
  if (next === current) throw new WorkspaceError("현재와 다른 비밀번호를 입력해 주세요.");
  if (next !== input.confirmPassword) throw new WorkspaceError("새 비밀번호 확인이 일치하지 않아요.");
  const row = db().prepare("SELECT salt,passwordHash FROM sellers WHERE id=?").get(account.id);
  if (!row || !(await passwordMatches(current, String(row.salt), String(row.passwordHash)))) {
    throw new WorkspaceError("현재 비밀번호를 확인해 주세요.", 400);
  }
  const salt = randomBytes(16).toString("hex");
  const hash = (await hashPassword(next, salt)).toString("hex");
  transaction(() => {
    const changed = db().prepare(`UPDATE sellers SET salt=?,passwordHash=? WHERE id=? AND passwordHash=? AND suspendedAt IS NULL
      AND EXISTS (SELECT 1 FROM sessions WHERE token=? AND accountId=? AND expiresAt>?)`)
      .run(salt, hash, account.id, String(row.passwordHash), sessionKey(token), account.id, nowIso());
    if (!changed.changes) throw new WorkspaceError("계정 정보가 변경됐어요. 다시 로그인해 주세요.", 409);
    db().prepare("DELETE FROM sessions WHERE accountId=? AND token<>?").run(account.id, sessionKey(token));
  });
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

function campaignDetail(input: Input) {
  const title = clean(input, "title", 100);
  const platform = clean(input, "platform", 100);
  const notes = clean(input, "notes", 1000);
  if (!title || !platforms.includes(platform)) throw new WorkspaceError("방송 이름과 플랫폼을 확인해 주세요.");
  const otherPlatform = platform === "기타" ? clean(input, "otherPlatform", 100) : "";
  if (platform === "기타" && !otherPlatform) throw new WorkspaceError("기타 플랫폼 이름을 입력해 주세요.");
  const startsAt = startTime(clean(input, "startsAt", 16));
  const channelUrl = submittedUrl(clean(input, "channelUrl", 2048));
  const creative = clean({ creativeUrl: input.creativeUrl ?? "" }, "creativeUrl", 2048);
  return { title, platform: otherPlatform || platform, startsAt, channelUrl, notes, creativeUrl: creative ? submittedUrl(creative) : "" };
}

function recordCampaign(id: string, status: Status, action: CampaignHistory["action"], actor: string, message = "", internalNote = "") {
  db().prepare("INSERT INTO campaign_history (campaignId,status,action,message,internalNote,actor,createdAt) VALUES (?,?,?,?,?,?,?)")
    .run(id, status, action, message, internalNote, actor, nowIso());
}

function createCampaign(input: Input, owner: Account) {
  const agency = owner.role === "agency";
  if (owner.agencyId) throw new WorkspaceError("소속 에이전시에서 광고를 신청해 주세요.", 403);
  const ownerId = agency ? clean(input, "sellerId", 64) : owner.id;
  const requestKey = clean(input, "requestKey", 64);
  if (!/^[0-9a-f-]{36}$/.test(requestKey)) throw new WorkspaceError("신청서를 다시 열어 주세요.");
  return transaction(() => {
    if (agency && !db().prepare("SELECT id FROM sellers WHERE id=? AND role='seller' AND agencyId=? AND suspendedAt IS NULL").get(ownerId, owner.id)) {
      throw new WorkspaceError("신청 가능한 소속 셀러를 선택해 주세요.", 404);
    }
    const existing = db().prepare("SELECT id,offerId FROM campaigns WHERE ownerId = ? AND requestKey = ? AND COALESCE(payerId,ownerId)=?").get(ownerId, requestKey, owner.id);
    if (existing) {
      if (existing.offerId !== input.offerId) throw new WorkspaceError("다른 광고에 사용된 신청 번호예요. 신청서를 다시 열어 주세요.", 409);
      return { campaignId: String(existing.id) };
    }
    const { title, platform, startsAt, channelUrl, notes, creativeUrl } = campaignDetail(input);
    const offerId = clean(input, "offerId", 32);
    const settings = catalogSettings("admin", ownerId);
    const catalog = currentCatalog(settings);
    const offer = [...catalog.offers, ...catalog.packages].find(({ id }) => id === offerId);
    const rule = settings.find(({ id }) => id === offerId);
    if (!offer && offerId !== "membership") throw new WorkspaceError("현재 신청 가능한 광고 상품을 다시 선택해 주세요.", 409);
    if (agency && (!offer || offer.price === null || offer.agencyPrice === null || offer.price < offer.agencyPrice)) {
      throw new WorkspaceError("에이전시 공급가와 셀러 판매가가 설정된 상품을 선택해 주세요.", 409);
    }
    const payUnit = agency ? offer?.agencyPrice ?? null : offer?.price ?? null;
    const quantity = input.quantity ?? 1;
    if (typeof quantity !== "number" || !Number.isSafeInteger(quantity) || quantity < (offer?.minQuantity ?? 1) || quantity > (offer?.maxQuantity ?? 1)) {
      throw new WorkspaceError(`광고 신청 수량은 ${offer?.minQuantity ?? 1}~${offer?.maxQuantity ?? 1}로 입력해 주세요.`);
    }
    if (rule?.media && payUnit !== null && payUnit < rule.media.unitCost) {
      throw new WorkspaceError("현재 매체 조건에서는 이 상품을 신청할 수 없어요. 운영팀에 문의해 주세요.", 409);
    }
    if (offer && Object.hasOwn(input, "expectedPrice") && input.expectedPrice !== payUnit) {
      throw new WorkspaceError("광고 가격이 변경됐어요. 화면을 새로고침해 현재 가격을 확인해 주세요.", 409);
    }
    const mode = testToolsEnabled() ? "mock" : "manual";
    const orderRule = adRule(offerId, mode);
    const application = validateAdApplication(offerId, owner.id, input.application, startsAt, mode);
    const total = payUnit === null ? 0 : adTotal(payUnit, quantity, orderRule.operations.surchargeBps);
    const sellerTotal = offer?.price == null ? null : adTotal(offer.price, quantity, orderRule.operations.surchargeBps);
    if (payUnit !== null && total < orderRule.operations.minimum) throw new WorkspaceError(`최소 신청 예산은 ${won(orderRule.operations.minimum)}이에요.`);
    if (Object.hasOwn(input, "expectedTotal") && input.expectedTotal !== total) throw new WorkspaceError("예상 광고비가 변경됐어요. 다시 확인해 주세요.", 409);
    if (agency) enforceAgencyAdBudget(owner.id, ownerId, total);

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
    } else if (offer && payUnit !== null) {
      // 정가 상품: 신청과 동시에 충전금에서 광고비를 예치한다.
      wallet.hold(owner.id, total, { refType: "campaign", refId: id, memo: `${offer.name} · ${title}`, actor: owner.name });
      billing = "held";
      charged = total;
    } else {
      billing = "unpaid"; // 견적 상품: 관리자가 금액을 정한 뒤 셀러가 충전금으로 결제
    }
    db().prepare(`
      INSERT INTO campaigns (id,ownerId,requestKey,title,platform,channelUrl,startsAt,notes,creativeUrl,offerName,price,clickTarget,slots,membershipId,status,billing,chargedAmount,createdAt,payerId,offerId,quantity,unitCost,sellerUnitPrice,payerUnitPrice,mediaProvider)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'requested',?,?,?,?,?,?,?,?,?,?)
    `).run(id, ownerId, requestKey, title, platform, channelUrl, startsAt, notes, creativeUrl, offer?.name ?? "멤버십 슬롯",
      offer ? sellerTotal : 0, slots ? slots * clickTargetPerSlot : offer?.clicks ? offer.clicks * quantity : null,
      slots, membership?.id ?? null, billing, charged, nowIso(), agency ? owner.id : null, offerId, quantity, rule?.media?.unitCost ?? null,
      offer?.price ?? null, payUnit, rule?.media?.provider ?? null);
    recordCampaign(id, "requested", "status", owner.name);
    saveAdApplication(id, offerId, owner.id, application, mode);
    return { campaignId: id };
  });
}

function buyMembership(input: Input, owner: Account) {
  transaction(() => {
    const planId = input.planId === "premium" ? "premium-plan" : input.planId;
    const plan = currentCatalog(catalogSettings()).plans.find(({ id }) => id === planId);
    if (!plan) throw new WorkspaceError("현재 구매 가능한 멤버십을 다시 선택해 주세요.", 409);
    if (Object.hasOwn(input, "expectedPrice") && input.expectedPrice !== plan.price) {
      throw new WorkspaceError("멤버십 가격이 변경됐어요. 화면을 새로고침해 현재 가격을 확인해 주세요.", 409);
    }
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

function findCampaign(id: string, account?: Account) {
  const campaign = db().prepare(`SELECT ${campaignFields} FROM campaigns c WHERE c.id = ?`).get(id) as CampaignRow | undefined;
  if (!campaign || (account?.role === "seller" && campaign.ownerId !== account.id) ||
    (account?.role === "agency" && campaign.payerId !== account.id)) throw new WorkspaceError("신청을 찾을 수 없어요.", 404);
  return campaign;
}

function campaignRevision(id: string) {
  return db().prepare("SELECT COALESCE(MAX(id), 0) AS revision FROM campaign_history WHERE campaignId=?").get(id)?.revision;
}

function updateCampaign(input: Input, owner: Account) {
  const id = clean(input, "id", 64);
  transaction(() => {
    const campaign = findCampaign(id, owner);
    if (owner.agencyId) throw new WorkspaceError("소속 에이전시에서 광고 내용을 수정할 수 있어요.", 403);
    if (campaign.status !== "requested") throw new WorkspaceError("검수 대기 중인 광고만 수정할 수 있어요.", 409);
    if (input.expectedRevision !== campaignRevision(id)) {
      throw new WorkspaceError("신청이 변경됐어요. 새로고침한 뒤 다시 수정해 주세요.", 409);
    }
    const { title, platform, startsAt, channelUrl, notes, creativeUrl } = campaignDetail(input);
    if (campaign.membershipId) {
      const membership = db().prepare("SELECT expiresAt FROM memberships WHERE id=?").get(campaign.membershipId);
      if (!membership || startsAt >= String(membership.expiresAt)) {
        throw new WorkspaceError("슬롯을 사용한 방송은 멤버십 유효기간 안으로 변경해 주세요.", 409);
      }
    }
    // 종료 일시를 받은 광고는 시작 일시가 종료 이후로 밀리지 않게 한다.
    const answers = db().prepare("SELECT answers FROM ad_applications WHERE campaignId=?").get(id)?.answers;
    const endTime = answers ? (JSON.parse(String(answers)) as { endTime?: string }).endTime : undefined;
    if (endTime && new Date(`${endTime}:00+09:00`).toISOString() <= startsAt) {
      throw new WorkspaceError(`시작 일시는 희망 종료 일시(${endTime.replace("T", " ")})보다 빨라야 해요. 종료 일시를 바꾸려면 신청서 수정에서 먼저 변경해 주세요.`, 409);
    }
    db().prepare("UPDATE campaigns SET title=?,platform=?,startsAt=?,channelUrl=?,notes=?,creativeUrl=? WHERE id=?")
      .run(title, platform, startsAt, channelUrl, notes, creativeUrl, id);
    recordCampaign(id, campaign.status, "edited", owner.name);
  });
}

function releaseCampaign(campaign: CampaignRow, actor: string, reason: string) {
  if (campaign.billing === "held" && campaign.chargedAmount > 0) {
    wallet.release(campaign.payerId ?? campaign.ownerId, campaign.chargedAmount, { refType: "campaign", refId: campaign.id, memo: `${reason} · ${campaign.title}`, actor });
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
    const campaign = findCampaign(id, account);
    if (account.agencyId) throw new WorkspaceError("소속 에이전시에서 광고를 관리해 주세요.", 403);
    if (account.role === "admin" && Object.hasOwn(input, "expectedRevision") && input.expectedRevision !== campaignRevision(id)) {
      throw new WorkspaceError("신청 내용이 변경됐어요. 화면을 새로고침하고 다시 검수해 주세요.", 409);
    }
    const allowed = account.role === "seller"
      ? next === "cancelled" && (campaign.status === "requested" || campaign.status === "approved")
      : account.role === "agency" && campaign.status === "requested"
        ? next === "cancelled" : transitions[campaign.status]?.includes(next);
    if (!allowed) throw new WorkspaceError("현재 신청 상태에서 선택할 수 없는 작업이에요.", 409);

    const adminDecision = account.role === "admin" && (next === "rejected" || next === "cancelled");
    if (adminDecision && !memo) throw new WorkspaceError("셀러에게 안내할 사유를 입력해 주세요.");
    if (next === "rejected" || next === "cancelled") {
      releaseCampaign(campaign, account.name, next === "rejected" ? "반려로 예치금 반환" : "취소로 예치금 반환");
    }
    if (next === "approved" && campaign.startsAt <= nowIso()) {
      throw new WorkspaceError("방송 시작 시각이 지나 승인할 수 없어요. 반려하거나 신청자에게 일정 수정을 요청해 주세요.", 409);
    }
    if (next === "approved" && campaign.billing === "unpaid") {
      const price = input.price;
      const minimum = db().prepare("SELECT minimum FROM ad_applications WHERE campaignId=?").get(id)?.minimum;
      const minPrice = Math.max(1000, (campaign.unitCost ?? 0) * (campaign.quantity ?? 1), Number(minimum ?? 0));
      if (typeof price !== "number" || !Number.isSafeInteger(price) || price < minPrice || price > 100000000) {
        throw new WorkspaceError("견적 광고비는 최소 1,000원 이상이며 매체 원가 합계 이상으로 입력해 주세요.");
      }
      db().prepare("UPDATE campaigns SET price = ? WHERE id = ?").run(price, id);
    }
    if (next === "scheduled") {
      if (campaign.billing === "unpaid") throw new WorkspaceError("셀러가 견적 광고비를 결제한 뒤 예약할 수 있어요.", 409);
      if (campaign.startsAt <= nowIso()) throw new WorkspaceError("방송 시작 시각이 지나 새 매체 예약을 할 수 없어요.", 409);
    }
    const reference = advanceDeliveries(id, next);
    if (reference) db().prepare("UPDATE campaigns SET providerReference = ? WHERE id = ?").run(reference, id);
    if (next === "live" && campaign.billing === "held" && !deferCapture(id)) {
      // 집행 시작 시점에 예치금을 실제 광고비로 확정 차감
      wallet.capture(campaign.payerId ?? campaign.ownerId, campaign.chargedAmount, { refType: "campaign", refId: id, memo: `광고 집행 시작 · ${campaign.title}`, actor: account.name });
      db().prepare("UPDATE campaigns SET billing = 'captured' WHERE id = ?").run(id);
    }
    const sharedMemo = adminDecision ? memo : "";
    db().prepare("UPDATE campaigns SET status=?, adminMemo=CASE WHEN ? <> '' THEN ? ELSE adminMemo END WHERE id=?")
      .run(next, sharedMemo, sharedMemo, id);
    recordCampaign(id, next, "status", account.name, sharedMemo, account.role === "admin" && !sharedMemo ? memo : "");
  });
}

function payQuote(input: Input, account: Account) {
  const id = clean(input, "id", 64);
  transaction(() => {
    const campaign = findCampaign(id, account);
    if (campaign.status !== "approved" || campaign.billing !== "unpaid" || !campaign.price) throw new WorkspaceError("결제할 견적이 없어요.", 409);
    if (campaign.startsAt <= nowIso()) throw new WorkspaceError("방송 시작 시각이 지나 견적을 결제할 수 없어요. 신청을 취소하고 새 일정으로 신청해 주세요.", 409);
    wallet.hold(account.id, campaign.price, { refType: "campaign", refId: id, memo: `견적 광고비 · ${campaign.title}`, actor: account.name });
    db().prepare("UPDATE campaigns SET billing = 'held', chargedAmount = ? WHERE id = ?").run(campaign.price, id);
    recordCampaign(id, campaign.status, "quotePaid", account.name);
  });
}

function saveMetrics(input: Input, account: Account) {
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
  transaction(() => {
    const campaign = findCampaign(id);
    if (campaign.status !== "live" && campaign.status !== "completed") {
      throw new WorkspaceError("집행 중이거나 완료된 광고의 성과를 등록할 수 있어요.", 409);
    }
    db().prepare("UPDATE campaigns SET clicks=?, visits=?, orders=?, revenue=? WHERE id=?").run(clicks, visits, orders, revenue, id);
    recordCampaign(id, campaign.status, "metrics", account.name);
  });
}

function saveChannel(input: Input, account: Account) {
  const name = clean(input, "name", 80);
  const platform = clean(input, "platform", 100);
  if (!name || !platforms.includes(platform)) throw new WorkspaceError("채널 이름과 플랫폼을 확인해 주세요.");
  const other = platform === "기타" ? clean(input, "otherPlatform", 100) : "";
  if (platform === "기타" && !other) throw new WorkspaceError("기타 플랫폼의 이름을 입력해 주세요.");
  const url = submittedUrl(clean(input, "url", 2048));
  const now = nowIso();
  const id = input.id ? clean(input, "id", 64) : "";
  if (id) {
    const result = db().prepare("UPDATE seller_channels SET name=?,platform=?,otherPlatform=?,url=?,updatedAt=? WHERE id=? AND ownerId=?")
      .run(name, platform, other, url, now, id, account.id);
    if (!result.changes) throw new WorkspaceError("채널을 찾을 수 없어요.", 404);
  } else {
    db().prepare("INSERT INTO seller_channels (id,ownerId,name,platform,otherPlatform,url,createdAt,updatedAt) VALUES (?,?,?,?,?,?,?,?)")
      .run(randomUUID(), account.id, name, platform, other, url, now, now);
  }
}

function removeChannel(input: Input, account: Account) {
  const id = clean(input, "id", 64);
  if (!db().prepare("DELETE FROM seller_channels WHERE id=? AND ownerId=?").run(id, account.id).changes) {
    throw new WorkspaceError("채널을 찾을 수 없어요.", 404);
  }
}

function setSellerAccess(input: Input, account: Account) {
  const id = clean(input, "sellerId", 64);
  const reason = clean(input, "reason", 300);
  const status = input.status;
  if (!reason || (status !== "suspended" && status !== "restored")) throw new WorkspaceError("계정 처리 상태와 사유를 확인해 주세요.");
  if ([demoSellerId, demoAgencyId, demoAgencySellerId].includes(id)) throw new WorkspaceError("테스트 계정의 접근 상태는 바꿀 수 없어요.", 403);
  transaction(() => {
    const seller = db().prepare("SELECT suspendedAt FROM sellers WHERE id=?").get(id);
    if (!seller) throw new WorkspaceError("회원을 찾을 수 없어요.", 404);
    const suspend = status === "suspended";
    if (suspend === Boolean(seller.suspendedAt)) throw new WorkspaceError("이미 적용된 계정 상태예요.", 409);
    const now = nowIso();
    db().prepare("UPDATE sellers SET suspendedAt=? WHERE id=?").run(suspend ? now : null, id);
    if (suspend) db().prepare("DELETE FROM sessions WHERE accountId=?").run(id);
    db().prepare("INSERT INTO seller_status_history (sellerId,action,reason,actor,createdAt) VALUES (?,?,?,?,?)").run(id, status, reason, account.name, now);
  });
}

function requireWallet(account: Account) {
  if (account.role === "admin" || account.agencyId) throw new WorkspaceError("직접 가입 셀러와 에이전시만 충전금을 사용할 수 있어요.", 403);
}

function adjustWallet(input: Input, account: Account) {
  const sellerId = clean(input, "sellerId", 64);
  const amount = input.amount;
  const memo = clean(input, "memo", 200);
  if (!memo) throw new WorkspaceError("지급·차감 사유를 입력해 주세요.");
  if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount === 0 || Math.abs(amount) > 10000000) {
    throw new WorkspaceError("금액을 확인해 주세요. (최대 1,000만 원)");
  }
  const member = db().prepare("SELECT agencyId FROM sellers WHERE id=?").get(sellerId);
  if (!member) throw new WorkspaceError("회원을 찾을 수 없어요.", 404);
  if (member.agencyId) throw new WorkspaceError("소속 셀러의 광고비는 에이전시 충전금으로 관리해요.", 403);
  transaction(() => {
    const ref = { refType: "admin" as const, refId: randomUUID(), memo, actor: account.name };
    if (amount > 0) wallet.adjustCredit(sellerId, amount, ref);
    else {
      try { wallet.adjustDebit(sellerId, -amount, ref); } catch (error) {
        if (!(error instanceof WalletError)) throw error;
        throw new WorkspaceError(`회원의 사용 가능 충전금은 ${won(walletSummary(sellerId).balance)}이에요. 그보다 많이 차감할 수 없어요.`, 409);
      }
    }
  });
}

/** 결과: 결제창 정보 등 화면에 따로 돌려줄 값 */
export async function updateWorkspace(account: Account, input: Input): Promise<Record<string, unknown> | void> {
  try {
    switch (input.action) {
      case "createCampaign": requireWallet(account); return createCampaign(input, account);
      case "updateCampaign": requireWallet(account); return updateCampaign(input, account);
      case "agencyRegisterSeller":
        requireRole(account.role, "agency");
        await registerMember(input, "seller", account);
        return;
      case "saveAgencyAdBudget":
        requireRole(account.role, "agency");
        return saveAgencyAdBudget(account.id, clean(input, "sellerId", 64), input.limit);
      case "updateProfile": {
        if (account.role === "admin") throw new WorkspaceError("관리자 프로필은 서버 설정에서 변경해 주세요.", 403);
        const profile = account.role === "seller" ? sellerProfile(input) : { name: clean(input, "name", 80), platforms: [], otherPlatform: "" };
        if (!profile.name) throw new WorkspaceError("계정 이름을 입력해 주세요.");
        const avatar = input.avatar ?? account.avatar;
        if (!validAvatar(avatar)) throw new WorkspaceError("프로필 캐릭터를 선택해 주세요.");
        db().prepare("UPDATE sellers SET name=?,platforms=?,otherPlatform=?,avatar=? WHERE id=?")
          .run(profile.name, JSON.stringify(profile.platforms), profile.otherPlatform, avatar, account.id);
        return;
      }
      case "saveChannel": requireRole(account.role, "seller"); return saveChannel(input, account);
      case "removeChannel": requireRole(account.role, "seller"); return removeChannel(input, account);
      case "buyMembership": requireRole(account.role, "seller"); requireWallet(account); return buyMembership(input, account);
      case "payQuote": requireRole(account.role, "seller"); requireWallet(account); return payQuote(input, account);
      case "createCharge":
        requireWallet(account);
        if (gateway().testMode && !testToolsEnabled()) throw new WorkspaceError("현재 충전 결제를 이용할 수 없어요.", 503);
        return await createCharge(account, input);
      case "confirmCharge": requireWallet(account); return { chargeStatus: await confirmCharge(account, input) };
      case "failCharge": requireWallet(account); return failCharge(account, input);
      case "requestRefund": requireWallet(account); return requestRefund(account, input);
      case "changeStatus": return changeStatus(input, account);
      case "saveMetrics": requireRole(account.role, "admin"); return saveMetrics(input, account);
      case "setSellerAccess": requireRole(account.role, "admin"); return setSellerAccess(input, account);
      case "saveCatalog": {
        requireRole(account.role, "admin");
        if (input.id === "premium" && input.kind !== "ad") throw new WorkspaceError("프리미엄 상품 코드가 분리됐어요. 화면을 다시 열고 저장해 주세요.", 409);
        try { saveOfferTermsAndPricing(input); }
        catch (error) {
          if (error instanceof Error && error.message === "INVALID_CATALOG") throw new WorkspaceError("원가, 공급가, 판매가와 신청 수량을 확인해 주세요.");
          throw error;
        }
        return;
      }
      case "saveSellerPrice": {
        requireRole(account.role, "admin");
        if (!saveSellerPrice(clean(input, "sellerId", 64), clean(input, "offerId", 32), input.price)) {
          throw new WorkspaceError("셀러, 광고 상품과 개별 가격을 확인해 주세요.");
        }
        return;
      }
      case "syncMediaTerms": {
        requireRole(account.role, "admin");
        const id = clean(input, "id", 32);
        const provider = input.provider;
        if (provider !== "buzzvil" && provider !== "adpopcorn") throw new WorkspaceError("연동할 광고 매체를 선택해 주세요.");
        const operations = adRule(id).operations;
        const code = operations.provider === provider ? operations.code : "";
        const terms = await fetchMediaTerms(provider, id, code).catch(() => {
          throw new WorkspaceError("매체 조건을 불러올 수 없어요. 연결 설정과 상품 매핑을 확인해 주세요.", 502);
        });
        if (!saveMediaTerms(id, terms)) throw new WorkspaceError("매체 API가 반환한 원가와 수량 조건을 확인해 주세요.", 502);
        return;
      }
      case "adjustWallet": requireRole(account.role, "admin"); return adjustWallet(input, account);
      case "refundCharge": requireRole(account.role, "admin"); return await refundCharge(account.name, input);
      case "rejectRefund": requireRole(account.role, "admin"); return rejectRefundRequest(account.name, input);
      default: throw new WorkspaceError("지원하지 않는 작업이에요.");
    }
  } catch (error) {
    if (error instanceof WalletError || error instanceof BillingError || error instanceof AdsError) throw new WorkspaceError(error.message, error.status);
    throw error;
  }
}
