export type Offer = {
  id: string;
  name: string;
  label: string;
  description: string;
  outcome: string;
  category: string;
  price: number | null;
  priceKind?: "from" | "quote" | "performance";
  clicks?: number;
  color: string;
  icon: string;
  includes?: string[];
  consultation?: boolean;
};

export const offers: Offer[] = [
  { id: "live", name: "라이브 부스터", label: "LIVE BOOSTER", description: "라이브가 시작되는 시간에 맞춰 특가를 알리고, 관심 고객을 방송이나 상품 페이지로 안내해요.", outcome: "광고 클릭 1,000회 목표", category: "방송 유입", price: 15000, priceKind: "from", clicks: 1000, color: "blue", icon: "radio" },
  { id: "alert", name: "라이브 알리미", label: "LIVE ALERT", description: "라이브 방송 전에 일정과 특가 상품을 알리고, 관심 고객이 방송 알림을 신청하도록 유도해요.", outcome: "방송 초기 유입 준비", category: "사전 홍보", price: 30000, priceKind: "from", color: "violet", icon: "bell" },
  { id: "shorts", name: "쇼츠 부스터", label: "SHORTS BOOST", description: "상품 사용법이나 방송 혜택을 짧은 영상으로 보여주고, 관심 고객을 상품 페이지로 안내해요.", outcome: "잠재 고객의 상품 탐색", category: "콘텐츠", price: 49000, priceKind: "from", color: "sky", icon: "video" },
  { id: "coupon", name: "쿠폰 부스터", label: "COUPON BOOST", description: "방송 전용 쿠폰과 사용 조건을 알려 관심 고객의 상품 탐색과 구매를 유도해요.", outcome: "쿠폰 발급 및 구매 전환", category: "구매 전환", price: 49000, priceKind: "from", color: "green", icon: "ticket" },
  { id: "quiz", name: "퀴즈 부스터", label: "QUIZ BOOST", description: "상품의 특징이나 라이브 특가를 퀴즈로 소개해 고객이 혜택을 직접 살펴보도록 유도해요.", outcome: "프로모션 인지도 향상", category: "콘텐츠", price: null, priceKind: "quote", color: "amber", icon: "sparkles" },
  { id: "sales", name: "세일즈 부스터", label: "SALES BOOST", description: "라이브에서 소개한 상품의 구매를 유도하고, 취소·반품을 제외한 구매 성과를 확인할 수 있어요.", outcome: "구매 확정 기반 성과 측정", category: "구매 전환", price: null, priceKind: "performance", color: "blue", icon: "cart" },
  { id: "return", name: "리턴 부스터", label: "RETURN BOOST", description: "이전에 상품을 보거나 구매한 고객에게 다음 라이브 일정과 새 혜택을 다시 알려요.", outcome: "재방문 및 재구매 유도", category: "구매 전환", price: 49000, priceKind: "from", color: "violet", icon: "repeat" },
  { id: "review", name: "리뷰 부스터", label: "REVIEW BOOST", description: "사용 허락을 받은 구매 후기로 라이브 판매 상품을 소개하고, 구매를 고민하는 고객을 상품 페이지로 안내해요.", outcome: "상품 신뢰도 향상", category: "콘텐츠", price: 49000, priceKind: "from", color: "amber", icon: "star" },
  { id: "live-quick", name: "라이브 퀵", label: "LIVE QUICK", description: "짧은 특가 방송 한 회차에 맞춰 소규모 방문 유도 광고를 상담할 수 있어요.", outcome: "소규모 유입 테스트", category: "방송 유입", price: null, color: "sky", icon: "radio", consultation: true },
  { id: "shopping", name: "쇼핑 부스터", label: "SHOPPING BOOST", description: "라이브에서 소개할 상품을 카드로 보여주고, 관심 고객을 판매 페이지로 안내하는 광고예요.", outcome: "상품 페이지 유입", category: "구매 전환", price: null, color: "blue", icon: "cart", consultation: true },
  { id: "brand", name: "브랜드 부스터", label: "BRAND BOOST", description: "라이브에서 소개할 브랜드와 대표 상품을 알릴 수 있도록 광고 지면을 협의해요.", outcome: "브랜드 인지도", category: "인지도·노출", price: null, color: "sky", icon: "layers", consultation: true },
  { id: "premium", name: "프리미엄 부스터", label: "PREMIUM BOOST", description: "브랜드 행사나 중요한 라이브 방송을 홍보할 수 있도록 행사 일정과 희망 지면에 맞춰 집중 노출을 협의해요.", outcome: "집중 노출", category: "인지도·노출", price: null, color: "violet", icon: "star", consultation: true },
  { id: "time", name: "타임 부스터", label: "TIME BOOST", description: "특가 방송 시작이나 신상품 공개 시각에 맞춰 광고를 집중할 시간대를 협의해요.", outcome: "시간대 집중 노출", category: "인지도·노출", price: null, color: "amber", icon: "bell", consultation: true },
  { id: "quiz-lite", name: "퀴즈 부스터 라이트", label: "QUIZ BOOST LITE", description: "라이브에서 소개할 상품이나 핵심 혜택을 한 문항으로 알리는 참여형 광고예요.", outcome: "간단한 상품 퀴즈", category: "콘텐츠", price: null, color: "amber", icon: "sparkles", consultation: true },
  { id: "mission", name: "미션 부스터", label: "MISSION BOOST", description: "라이브 상품 프로모션에 맞춰 가입이나 여러 단계의 참여 조건을 정하고 완료 여부를 확인하는 광고예요.", outcome: "검증 가능한 행동 전환", category: "구매 전환", price: null, color: "green", icon: "ticket", consultation: true },
  { id: "app", name: "앱 부스터", label: "APP BOOST", description: "방송 상품을 판매하는 앱의 설치나 첫 실행 등 원하는 행동을 측정하는 광고예요.", outcome: "앱 설치·이용 전환", category: "구매 전환", price: null, color: "blue", icon: "cart", consultation: true },
];

export const packages: Offer[] = [
  { id: "start", name: "스타트 패키지", label: "START PACK", description: "첫 방송 광고에 적합한 구성으로, 방송 일정과 특가를 알리고 광고 유입을 확인할 수 있어요.", outcome: "초기 방송 유입 확대", category: "방송 패키지", price: 39000, clicks: 2000, color: "sky", icon: "layers", includes: ["라이브 부스터", "방송 전 사전 홍보", "기본 광고 이미지", "성과 리포트"] },
  { id: "growth", name: "그로스 패키지", label: "GROWTH PACK", description: "정기 방송을 사전에 홍보하고 라이브 쿠폰으로 상품 탐색과 구매를 유도하는 구성이에요.", outcome: "신규 고객 유입 및 구매 유도", category: "방송 패키지", price: 99000, clicks: 5000, color: "blue", icon: "layers", includes: ["라이브 부스터 및 사전 광고", "라이브 쿠폰", "맞춤 소재 및 성별·연령 타깃", "상세 성과 리포트"] },
  { id: "sales-pack", name: "세일즈 패키지", label: "SALES PACK", description: "사전 알림과 쇼츠로 방송을 알리고, 쿠폰과 종료 후 재광고로 구매와 재방문을 유도해요.", outcome: "구매 전환과 광고 효율 측정", category: "방송 패키지", price: 199000, clicks: 10000, color: "violet", icon: "layers", includes: ["사전 알림 및 쇼츠 홍보", "구매 쿠폰", "방송 후 리타겟팅", "구매 전환 및 ROAS 분석"] },
  { id: "mega", name: "메가 라이브 패키지", label: "MEGA LIVE PACK", description: "대형 라이브 방송이나 브랜드 행사에 맞춰 집중 홍보와 구매·재구매 유도를 준비하는 구성이에요.", outcome: "집중 홍보 및 재구매 유도", category: "방송 패키지", price: 499000, priceKind: "from", clicks: 25000, color: "amber", icon: "layers", includes: ["프라임타임 집중 광고", "맞춤 타깃과 숏폼", "구매 및 재구매 프로모션", "전담 광고 매니저"] },
];

export const plans = [
  { id: "basic", name: "BASIC", price: 99000, slots: 4, description: "월 4회 안팎의 라이브 방송에 광고를 배정하려는 셀러", benefits: ["일반 시간대 예약", "기본 성과 리포트"] },
  { id: "standard", name: "STANDARD", price: 199000, slots: 8, description: "매주 정기 라이브의 광고를 미리 준비하려는 셀러", benefits: ["기본 타깃 설정", "상세 성과 리포트"] },
  { id: "pro", name: "PRO", price: 399000, slots: 16, description: "매주 여러 방송을 홍보하며 광고 타깃과 성과를 관리하려는 셀러", benefits: ["고급 타깃 설정", "광고 성과 분석"] },
  { id: "premium-plan", name: "PREMIUM", price: 799000, slots: 30, description: "여러 라이브 채널의 광고 일정을 함께 관리하는 셀러 팀", benefits: ["다수 채널 관리", "전담 매니저"] },
];

export type MediaTerms = { provider: "buzzvil" | "adpopcorn" | "mock"; unitCost: number; minQuantity: number; maxQuantity: number };
export type CatalogSetting = {
  id: string; price: number | null; enabled: boolean; minQuantity?: number; maxQuantity?: number;
  agencyPrice?: number | null; media?: MediaTerms; configuredMin?: number; configuredMax?: number;
};
export type Plan = typeof plans[number];

export function currentCatalog(settings: CatalogSetting[], includePaused = false) {
  const byId = new Map(settings.map((setting) => [setting.id, setting]));
  function apply<T extends { id: string; price: number | null; consultation?: boolean }>(items: T[]) {
    return items.flatMap((item) => {
      const setting = byId.get(item.id);
      const enabled = setting?.enabled ?? !item.consultation;
      return enabled || includePaused ? [{
        ...item, enabled, price: (setting ? setting.price : item.price) as T["price"],
        minQuantity: setting?.minQuantity ?? 1, maxQuantity: setting?.maxQuantity ?? 1, agencyPrice: setting?.agencyPrice ?? null,
      }] : [];
    });
  }
  return { offers: apply(offers), packages: apply(packages), plans: apply(plans) };
}

export const platforms = ["그립 (Grip)", "클릭메이트 (Clickmate)", "네이버 쇼핑라이브", "유튜브 (YouTube)", "틱톡 (TikTok)", "페이스북 (Facebook)", "인스타그램 (Instagram)", "카카오쇼핑라이브", "쿠팡 라이브", "11번가 LIVE11", "G마켓 G라이브", "SSG.LIVE", "배민쇼핑라이브", "네이버 치지직", "SOOP", "셀러브릭스", "자사몰·자체 송출", "기타"];
export const clickTargetPerSlot = 1500;
export const findOffer = (id: string) => [...offers, ...packages].find((offer) => offer.id === id);
export const number = (value: number) => new Intl.NumberFormat("ko-KR").format(value);
export const won = (value: number) => `${number(value)}원`;
export const offerPrice = (offer: Offer) => {
  if (offer.price === null) return offer.priceKind === "performance" ? "성과형 견적" : "별도 견적";
  return `${won(offer.price)}${offer.priceKind === "from" ? "~" : ""}`;
};

// 충전 정책(시안). 실제 PG 계약·정산 조건에 맞춰 조정한다. 금액은 부가세 포함 기준.
export const chargePolicy = {
  min: 10000,
  max: 3000000,
  unit: 1000,
  presets: [50000, 100000, 300000, 500000, 1000000],
  pendingMinutes: 30, // 결제창을 연 뒤 이 시간이 지나면 만료
};
export const vatOf = (amount: number) => Math.round(amount / 11);
