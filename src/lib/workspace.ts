import type { CatalogSetting } from "./catalog";

export type Status = "requested" | "approved" | "scheduled" | "live" | "completed" | "rejected" | "cancelled";
export type Billing = "none" | "unpaid" | "held" | "captured" | "released";
export type Role = "seller" | "agency" | "admin";

export const sections = ["dashboard", "wallet", "catalog", "membership", "apply", "schedule", "calculator", "profile", "channels"] as const;
export type Section = typeof sections[number];
export const adminTabs = ["overview", "campaigns", "sellers", "agencies", "payments", "ledger", "products", "integrations", "site", "inquiries"] as const;
export type AdminTab = typeof adminTabs[number];
export const agencyTabs = ["overview", "sellers", "apply", "campaigns", "wallet", "profile"] as const;
export type AgencyTab = typeof agencyTabs[number];

export function safeAccountNext(value: unknown): string {
  if (typeof value !== "string") return "";
  if (/^\/(dashboard|wallet|membership|schedule|profile|channels|apply(?:(?:\?offer=|\/)[a-z-]+)?)$/.test(value) ||
      /^\/agency\/apply\?offer=[a-z-]+$/.test(value) || value === "/admin" || value === "/agency" ||
      adminTabs.some((tab) => value === `/admin/${tab}`) || agencyTabs.some((tab) => value === `/agency/${tab}`)) return value;
  return "";
}

export function accountDestination(role: Role, value: unknown) {
  const next = safeAccountNext(value);
  if (role === "admin") return next.startsWith("/admin") ? next : "/admin";
  if (role === "agency") return next.startsWith("/agency") ? next : "/agency";
  return next && !next.startsWith("/admin") && !next.startsWith("/agency") ? next : "/dashboard";
}

export function agencyCommission(campaign: Pick<Campaign, "price" | "chargedAmount" | "billing">) {
  if (campaign.billing !== "captured" && campaign.billing !== "held") return 0;
  return (campaign.price ?? 0) - campaign.chargedAmount;
}

export type Campaign = {
  id: string;
  title: string;
  platform: string;
  channelUrl: string;
  startsAt: string;
  notes: string;
  creativeUrl: string;
  offerName: string;
  price: number | null;
  clickTarget: number | null;
  slots: number;
  status: Status;
  billing: Billing;
  chargedAmount: number;
  createdAt: string;
  adminMemo: string;
  providerReference: string | null;
  clicks: number | null;
  visits: number | null;
  orders: number | null;
  revenue: number | null;
  sellerName?: string;
  ownerId?: string;
  history: CampaignHistory[];
  quantity?: number;
  sellerUnitPrice?: number | null;
  payerUnitPrice?: number | null;
  unitCost?: number | null;
  mediaProvider?: string | null;
  agencyName?: string | null;
  payerId?: string | null;
};

export type CampaignHistory = {
  id: number; status: Status; action: "status" | "edited" | "quotePaid" | "metrics";
  message: string; createdAt: string; internalNote?: string; actor?: string;
};
export type Channel = { id: string; name: string; platform: string; otherPlatform: string; url: string };
export type SellerStatusEvent = { id: number; action: "suspended" | "restored"; reason: string; actor: string; createdAt: string };

export type Membership = { name: string; slots: number; remaining: number; expiresAt: string };
export type Wallet = { balance: number; held: number; totalCharged: number; totalSpent: number; totalRefunded: number; totalAdjusted: number };

export type PaymentStatus = "ready" | "waiting_deposit" | "paid" | "failed" | "expired" | "partial_refunded" | "refunded";
export type Payment = {
  id: string;
  orderId: string;
  orderName: string;
  amount: number;
  method: string;
  provider: string;
  status: PaymentStatus;
  refundedAmount: number;
  refundRequestedAt: string | null;
  refundReason: string;
  refundResponse: string;
  virtualAccount: { bank: string; accountNumber: string; holder: string; dueAt: string } | null;
  receiptUrl: string | null;
  failReason: string;
  requestedAt: string;
  approvedAt: string | null;
  paymentKey?: string | null;
  sellerName?: string;
  ownerId?: string;
  /** 관리자 화면 전용: 결제 회원의 사용 가능 충전금 */
  ownerBalance?: number;
};

export type LedgerType = "charge" | "hold" | "release" | "capture" | "purchase" | "refund" | "refund_reversal" | "adjust_credit" | "adjust_debit";
export type LedgerEntry = {
  id: string;
  type: LedgerType;
  amount: number;
  balanceAfter: number;
  heldAfter: number;
  refType: string;
  refId: string;
  memo: string;
  actor: string;
  createdAt: string;
  sellerName?: string;
};

export type SellerSummary = {
  id: string;
  name: string;
  email: string;
  platforms: string[];
  createdAt: string;
  balance: number;
  held: number;
  charged: number;
  spent: number;
  campaigns: number;
  activeCampaigns: number;
  membership: string | null;
  demo: boolean;
  suspendedAt: string | null;
  accessHistory: SellerStatusEvent[];
  avatar: number;
  agencyId: string | null;
  agencyName: string | null;
  prices: Record<string, number>;
};

export type AgencySummary = {
  id: string; name: string; email: string; code: string; createdAt: string; avatar: number;
  sellers: number; balance: number; held: number; charged: number; spent: number; campaigns: number;
  activeCampaigns: number; grossCommission: number; suspendedAt: string | null; demo: boolean; accessHistory: SellerStatusEvent[];
};
export type AgencySeller = { id: string; name: string; email: string; platforms: string[]; otherPlatform: string; avatar: number; suspendedAt: string | null; prices: Record<string, number>; monthlyAdBudget: number | null; monthAllocated: number };
export type AccountActivity = { campaigns: Campaign[]; wallet: Wallet; payments: Payment[]; ledger: LedgerEntry[] };

export type AdminData = {
  stats: {
    sellers: number;
    newSellers7d: number;
    charged: number;
    charged30d: number;
    spent: number;
    liability: number; // 셀러들이 보유한 충전금 + 예치금 합계 (미사용 부채)
    held: number;
    refunded: number;
    pendingReview: number;
    live: number;
    refundRequests: number;
    waitingDeposit: number;
    pendingInquiries: number;
    overdueCampaigns: number;
  };
  daily: { date: string; charged: number; spent: number }[];
  sellers: SellerSummary[];
  agencies: AgencySummary[];
  payments: Payment[];
  pendingPayments: Payment[];
  ledger: LedgerEntry[];
  campaigns: Campaign[];
  gateway: { id: string; name: string; testMode: boolean; methods: string[] };
  media: { id: string; name: string; testMode: boolean };
};

export type Workspace = {
  user: { role: Role; name: string; email: string; platforms: string[]; otherPlatform: string; demo: boolean; avatar?: number; agencyId?: string | null; agencyName?: string | null } | null;
  campaigns: Campaign[];
  channels: Channel[];
  catalog: CatalogSetting[];
  membership: Membership | null;
  wallet: Wallet | null;
  payments: Payment[];
  ledger: LedgerEntry[];
  admin: AdminData | null;
  agency: { code: string; inviteKey: string; sellers: AgencySeller[] } | null;
  testTools: boolean;
  checkoutAvailable: boolean;
};

export const emptyWorkspace: Workspace = { user: null, campaigns: [], channels: [], catalog: [], membership: null, wallet: null, payments: [], ledger: [], admin: null, agency: null, testTools: false, checkoutAvailable: false };

export function seoulDateTimeInput(iso: string) {
  return new Date(Date.parse(iso) + 9 * 3600000).toISOString().slice(0, 16);
}

export function campaignNeedsAttention(campaign: Pick<Campaign, "status" | "startsAt">, now: string) {
  return (campaign.status === "requested" || campaign.status === "approved" || campaign.status === "scheduled") && campaign.startsAt <= now;
}

export const statusLabel: Record<Status, string> = {
  requested: "검수 대기",
  approved: "승인",
  scheduled: "예약 완료",
  live: "집행 중",
  completed: "완료",
  rejected: "반려",
  cancelled: "취소",
};

export const billingLabel: Record<Billing, string> = {
  none: "과금 없음",
  unpaid: "결제 대기",
  held: "광고비 예치",
  captured: "광고비 차감",
  released: "예치금 반환",
};

export const paymentStatusLabel: Record<PaymentStatus, string> = {
  ready: "결제 진행 중",
  waiting_deposit: "입금 대기",
  paid: "충전 완료",
  failed: "결제 실패",
  expired: "결제 만료",
  partial_refunded: "부분 환불",
  refunded: "환불 완료",
};

export const ledgerLabel: Record<LedgerType, string> = {
  charge: "충전",
  hold: "광고비 예치",
  release: "예치금 반환",
  capture: "광고 집행 차감",
  purchase: "멤버십 구매",
  refund: "환불",
  refund_reversal: "환불 실패 복원",
  adjust_credit: "관리자 지급",
  adjust_debit: "관리자 차감",
};

/** 사용 가능 금액(balance)이 늘어나는 원장 유형 */
export const ledgerSign: Record<LedgerType, 1 | -1 | 0> = {
  charge: 1, release: 1, refund_reversal: 1, adjust_credit: 1,
  hold: -1, purchase: -1, refund: -1, adjust_debit: -1,
  capture: 0,
};

export function seoulTime(iso: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", ...options }).format(new Date(iso));
}

export function estimate(adCost: number, clicks: number, conversionPercent: number, orderValue: number, marginPercent: number) {
  const orders = Math.floor(clicks * Math.round(conversionPercent * 100) / 10000);
  const revenue = orders * orderValue;
  const contributionPerOrder = orderValue * marginPercent / 100;
  const potentialContribution = clicks * contributionPerOrder;
  return {
    orders,
    revenue,
    roas: adCost > 0 ? revenue / adCost * 100 : null,
    acquisitionCost: orders > 0 ? Math.round(adCost / orders) : null,
    contribution: Math.round(orders * contributionPerOrder - adCost),
    breakEven: potentialContribution > 0 ? adCost / potentialContribution * 100 : null,
  };
}
