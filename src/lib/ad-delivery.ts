import type { AdAnswers, AdForm } from "./ad-products";

export const deliveryStatuses = {
  queued: "광고 신청 완료", received: "외부 광고 접수", reviewing: "광고 심사 중",
  approved: "광고 승인", needs_changes: "수정 요청", rejected: "광고 반려",
  scheduled: "광고 집행 예약", live: "광고 집행 중", stopped: "광고 집행 중단",
  cancelled: "광고 취소", completed: "광고 집행 종료", collecting: "광고 결과 수집",
  settled: "최종 정산", error: "연동 확인 필요",
} as const;
export type DeliveryStatus = keyof typeof deliveryStatuses;
export const adMetrics = {
  impressions: "광고 노출", clicks: "광고 클릭", target: "광고 목표 물량", delivered: "현재 집행 물량",
  videoViews: "영상 시청", videoCompleted: "영상 완료", quizEntries: "퀴즈 참여", quizCompleted: "퀴즈 완료",
  conversions: "검증된 전환", orders: "확정 구매", revenue: "광고 기여 매출", liveViewers: "실제 방송 시청자",
} as const;
export type AdMetrics = Partial<Record<keyof typeof adMetrics, number>>;
export const deliveryTransitions: Record<DeliveryStatus, DeliveryStatus[]> = {
  queued: ["received", "reviewing", "approved", "rejected", "cancelled", "error"],
  received: ["reviewing", "approved", "needs_changes", "rejected", "cancelled", "error"],
  reviewing: ["approved", "needs_changes", "rejected", "cancelled", "error"],
  approved: ["scheduled", "needs_changes", "rejected", "cancelled", "error"],
  needs_changes: ["reviewing", "rejected", "cancelled", "error"],
  rejected: [],
  scheduled: ["live", "cancelled", "error"],
  live: ["stopped", "completed", "error"],
  stopped: ["collecting", "completed"],
  cancelled: [],
  completed: ["collecting"],
  collecting: ["completed", "error"],
  settled: [],
  error: ["received", "reviewing", "approved", "needs_changes", "scheduled", "live", "stopped", "completed", "collecting", "cancelled", "rejected"],
};

export type DeliveryView = {
  id: string; name: string; status: DeliveryStatus; metrics: AdMetrics;
  simulation: boolean;
  updatedAt: string; syncedAt: string | null;
  series: { date: string; metrics: AdMetrics }[];
  history: { status: DeliveryStatus; createdAt: string; message?: string; detail?: string }[];
  internal?: {
    mode: "mock" | "manual" | "live"; provider: string; reference: string | null; reportReference: string | null; externalStatus: string | null;
    actualCost: number | null; reportedCost: number | null; productCode: string; reportMetricKeys: string[];
  };
};

export type CampaignAdView = {
  version: number; answers: { label: string; value: string }[]; assetId: string | null;
  deliveries: DeliveryView[]; summary: AdMetrics; settledAt: string | null; settledBilled: number | null;
  revision?: { form: AdForm; answers: AdAnswers; key: string };
  admin?: { captureAllowed: boolean; awaitingCapture: boolean; settlementMode: "fixed" | "usage"; actualCost: number | null; walletId: string; reserved: number };
};
