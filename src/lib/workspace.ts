export type Status = "requested" | "approved" | "scheduled" | "live" | "completed" | "rejected" | "cancelled";
export type Role = "seller" | "operator";
export const sections = ["dashboard", "catalog", "membership", "apply", "schedule", "calculator", "operations"] as const;
export type Section = typeof sections[number];

export type Campaign = {
  id: string;
  title: string;
  platform: string;
  channelUrl: string;
  startsAt: string;
  notes: string;
  offerName: string;
  price: number | null;
  clickTarget: number | null;
  slots: number;
  status: Status;
  clicks: number | null;
  visits: number | null;
  orders: number | null;
  revenue: number | null;
};

export type Membership = { name: string; slots: number; remaining: number; expiresAt: string };
export type Workspace = {
  user: { role: Role; name: string; platforms: string[]; otherPlatform: string } | null;
  campaigns: Campaign[];
  membership: Membership | null;
};

export const statusLabel: Record<Status, string> = {
  requested: "검수 대기",
  approved: "승인",
  scheduled: "예약 완료",
  live: "집행 중",
  completed: "완료",
  rejected: "반려",
  cancelled: "취소",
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
