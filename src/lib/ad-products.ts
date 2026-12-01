export const adFields = {
  product: { label: "판매 상품명", kind: "text" },
  benefit: { label: "상품 특징 및 방송 혜택", kind: "textarea" },
  productUrl: { label: "상품 판매 URL", kind: "url" },
  brand: { label: "브랜드 및 대표 상품", kind: "text" },
  objective: { label: "광고 목표", kind: "textarea" },
  placement: { label: "희망 광고 지면과 노출 조건", kind: "textarea" },
  endTime: { label: "희망 종료 일시 · 한국 시간", kind: "datetime-local" },
  videoUrl: { label: "숏폼 동영상 링크", kind: "url" },
  question: { label: "퀴즈 질문", kind: "textarea" },
  answer: { label: "정답", kind: "text" },
  hint: { label: "힌트", kind: "textarea" },
  review: { label: "사용 허락을 받은 실제 구매 후기", kind: "textarea" },
  reviewSource: { label: "후기 출처 링크", kind: "url" },
  alert: { label: "알림 신청 조건과 안내 문구", kind: "textarea" },
  coupon: { label: "쿠폰 혜택, 사용 조건 및 유효기간", kind: "textarea" },
  conversion: { label: "전환 인정 및 취소·반품 제외 기준", kind: "textarea" },
  tracking: { label: "전환 추적 방식 또는 연동 담당", kind: "textarea" },
  reward: { label: "희망 리워드 및 지급 조건", kind: "textarea" },
  audience: { label: "재광고 대상과 데이터 연동 방식", kind: "textarea" },
  mission: { label: "미션 내용과 완료 조건", kind: "textarea" },
  verification: { label: "미션 완료 검증 방법", kind: "textarea" },
  appName: { label: "앱 이름과 지원 운영체제", kind: "text" },
  appUrl: { label: "앱 스토어 설치 URL", kind: "url" },
  appAction: { label: "설치 또는 설치 후 행동 조건", kind: "textarea" },
  target: { label: "희망 타깃 및 제외 조건", kind: "textarea" },
} as const;

export type AdField = keyof typeof adFields;
type Field = { key: AdField; required: boolean; limit: number };
export type AdFormStep = { title: string; fields: Field[] };
export type AdForm = {
  version: number;
  steps: AdFormStep[];
  assetKinds: ("image" | "video")[];
  assetLimitMb: number;
  assetRequired: boolean;
};
export type AdAnswers = Partial<Record<AdField, string>>;

export function adTotal(unit: number, quantity: number, surchargeBps: number) {
  return Number((BigInt(unit) * BigInt(quantity) * BigInt(10000 + surchargeBps) + BigInt(9999)) / BigInt(10000));
}

const field = (key: AdField, required = true): Field => ({
  key, required, limit: adFields[key].kind === "url" ? 2048 : adFields[key].kind === "textarea" ? 500 : adFields[key].kind === "datetime-local" ? 16 : 100,
});
const step = (title: string, ...fields: Field[]): AdFormStep => ({ title, fields });
const product = step("판매 상품 정보", field("product"), field("benefit", false));
const live = [product];
const brand = [step("브랜드와 광고 목적", field("brand"), field("objective")), step("희망 노출 조건", field("placement", false))];
const quiz = [product, step("퀴즈 질문", field("question")), step("정답 및 힌트", field("answer"), field("hint", false))];
const recipes: Record<string, AdFormStep[]> = {
  live, "live-quick": live,
  shopping: [product, step("상품 판매 URL", field("productUrl"))],
  brand, premium: brand,
  time: [step("시간대 및 집행 조건", field("endTime"), field("placement"))],
  shorts: [step("숏폼 영상", field("videoUrl", false)), product, step("상품 판매 URL", field("productUrl"))],
  quiz, "quiz-lite": quiz,
  review: [product, step("구매 후기", field("review"), field("reviewSource", false))],
  alert: [product, step("알림 신청 조건", field("alert"))],
  coupon: [product, step("쿠폰 사용 조건", field("coupon"))],
  sales: [product, step("구매 전환 조건", field("conversion")), step("전환 추적 및 리워드", field("tracking"), field("reward", false))],
  return: [product, step("재광고 대상", field("audience"))],
  mission: [step("미션 정의", field("mission")), step("완료 검증과 리워드", field("verification"), field("reward", false))],
  app: [step("앱 정보 및 설치 주소", field("appName"), field("appUrl")), step("설치·실행 및 추적 조건", field("appAction"), field("tracking"))],
  membership: live,
};

// 기존 패키지 판매가와 포함 혜택을 유지하면서 운영에서 추적할 항목을 정의한다.
export const packageOffers: Record<string, string[]> = {
  start: ["live", "alert"],
  growth: ["live", "alert", "coupon"],
  "sales-pack": ["alert", "shorts", "coupon", "return"],
  mega: ["live", "shorts", "quiz", "sales", "return"],
};

export function defaultAdForm(offerId: string): AdForm {
  const components = packageOffers[offerId];
  const usedFields = new Set<AdField>();
  const steps = components
    ? components.flatMap((id) => recipes[id]).flatMap(({ title, fields }) => {
      const unique = fields.filter(({ key }) => !usedFields.has(key));
      unique.forEach(({ key }) => usedFields.add(key));
      return unique.length ? [{ title, fields: unique }] : [];
    })
    : recipes[offerId] ?? [];
  const hasVideo = offerId === "shorts" || components?.includes("shorts");
  return { version: 1, steps: [...steps, step("타깃 요청", field("target", false))], assetKinds: hasVideo ? ["video", "image"] : ["image", "video"], assetLimitMb: 20, assetRequired: false };
}

export function adAnswerError(field: Field, value: string | undefined): string | null {
  const label = adFields[field.key].label;
  if (!value?.trim()) return field.required ? `${label}을(를) 입력해 주세요.` : null;
  if (value.length > field.limit) return `${label}은(는) ${field.limit}자까지 입력할 수 있어요.`;
  if (adFields[field.key].kind === "url") {
    if (!URL.canParse(value)) return `${label}의 HTTPS 주소를 확인해 주세요.`;
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return `${label}의 HTTPS 주소를 확인해 주세요.`;
  }
  return null;
}

type ProductGuide = { billing: string; format: string; example: string; audience: string; metrics: string; condition: string; related: string[]; image: string };
type GuideRow = [string, string, string, string, string, string, string[], string];
const guides: Record<string, GuideRow> = {
  live: ["클릭 기준 · 확정 조건은 검수 시 안내", "라이브 방송 유입 카드", "뷰티 특가 카드에서 방송 페이지 열기", "첫 유입을 늘리고 싶은 정기 방송", "광고 클릭과 상품 페이지 방문", "방송 페이지는 광고 시작 전에 접속 가능해야 해요.", ["alert", "start"], "hero"],
  "live-quick": ["클릭 기준 검토 · 소액 집행 상담", "방송 일정에 맞춘 단일 광고", "짧은 특가 방송을 방문하도록 안내", "광고를 처음 시험하는 소규모 방송", "광고 클릭과 유입 추이", "최소 물량과 분할 집행 가능 여부는 상담에서 확인해요.", ["live", "start"], "hero"],
  shopping: ["클릭 기준(CPC) 검토", "상품 이미지와 판매 링크", "신제품 이미지에서 자사몰 상품 페이지로 이동", "제품 상세 페이지 방문을 늘리려는 셀러", "광고 클릭과 클릭당 비용", "장바구니와 구매는 별도의 전환 연동이 필요해요.", ["coupon", "growth"], "products"],
  brand: ["노출 기준(CPM) 검토", "브랜드 이미지 또는 배너", "브랜드 로고와 대표 상품을 함께 노출", "새 브랜드나 제품군을 소개하는 팀", "노출 수와 1,000회 노출당 비용", "노출 지면과 도달 범위는 검수·견적에서 확인해요.", ["premium", "time"], "products"],
  premium: ["프리미엄 노출(CPM+) 조건 협의", "프리미엄 지면에 맞춘 브랜드 소재", "시즌 행사 배너를 희망 지면에 노출", "주요 시즌에 브랜드 인지도를 높이려는 팀", "노출 수와 클릭률", "지면별 규격과 노출 재고를 확인한 뒤 확정해요.", ["brand", "mega"], "products"],
  time: ["지정 시간대(CPT) 견적", "특정 날짜·시간대 광고 지면", "신제품 공개 1시간 동안 배너 노출 희망", "시작 시간이 중요한 신제품 및 특가 행사", "집행 시간, 노출 수와 클릭 수", "시간대는 한국 시간으로 입력하고 재고를 검수에서 확인해요.", ["live", "premium"], "performance"],
  shorts: ["소재·집행 조건별 견적 또는 표시가", "세로 숏폼과 상품 링크", "사용법 영상에서 판매 페이지 열기", "영상으로 상품 사용법을 보여주는 셀러", "영상 조회 및 완료, 상품 클릭", "영상·음원 사용 권한을 확보해 주세요.", ["shopping", "sales-pack"], "channels"],
  quiz: ["퀴즈 참여형(CPQ) 견적", "상품 퀴즈와 힌트", "상품 페이지에서 정답 단서를 찾는 퀴즈", "상품의 특징이나 행사를 알리려는 팀", "퀴즈 참여 및 완료", "정답이 공개 정보로 검증 가능해야 해요.", ["quiz-lite", "mega"], "products"],
  "quiz-lite": ["간편 참여형 견적", "한 문항과 짧은 힌트", "이번 방송의 혜택을 고르는 단일 퀴즈", "핵심 혜택 하나를 알리고 싶은 셀러", "퀴즈 시작 및 완료", "상품별 최소 물량은 사전 협의해요.", ["quiz", "alert"], "products"],
  review: ["신청 수량과 표시가 기준", "실제 후기 인용과 상품 이미지", "사용 허락을 받은 구매 후기와 상품 링크 노출", "구매 검토 고객에게 선택 근거를 제공하는 셀러", "상품 클릭과 방문", "허위·편집 후기와 리뷰 작성 보상은 허용하지 않아요.", ["shopping", "coupon"], "join"],
  alert: ["신청 수량과 표시가 기준", "예고 카드 및 알림 신청 링크", "방송 1일 전 특가와 알림 신청 안내", "방송 전에 관심 고객을 모으려는 셀러", "광고 클릭과 검증된 알림 신청", "알림 신청 및 동의 절차를 사전 확인해 주세요.", ["live", "start"], "hero"],
  coupon: ["신청 수량과 표시가 기준", "할인 쿠폰 카드", "회원 전용 첫 구매 쿠폰 안내", "가격 혜택으로 구매를 유도하는 셀러", "쿠폰 발급과 확인된 사용", "적용 상품, 만료일, 최소 구매 조건을 표시해 주세요.", ["sales", "growth"], "join"],
  sales: ["확정 구매 기준 성과형 견적", "상품 광고와 전환 측정", "구매 확정과 반품을 구분해 매출 집계", "구매 전환을 측정할 수 있는 판매 채널", "확정 구매, 기여 매출과 ROAS", "반품 및 중복 구매 제외 기준과 추적 방식을 확인해요.", ["shopping", "sales-pack"], "performance"],
  return: ["신청 수량과 표시가 기준", "정책에 맞는 기존 고객 대상 광고", "상품 방문 고객에게 다음 방송 일정 안내", "재방문·재구매를 원하는 정기 셀러", "재방문과 검증된 구매", "개인 식별자나 고객 명단은 신청서에 입력하지 마세요.", ["live", "sales-pack"], "performance"],
  mission: ["검증된 행동 기준(CPA) 견적", "행동 조건을 안내하는 참여 광고", "정해진 단계를 마친 참가만 완료 처리", "구매 이외의 중요한 행동을 측정하는 팀", "미션 완료와 전환당 비용", "조건과 리워드 지급 정책을 사전 확인해요.", ["app", "sales"], "channels"],
  app: ["앱 설치·행동 기준(CPI·CPE) 견적", "앱 스토어로 연결되는 광고", "앱 설치 또는 첫 실행을 완료한 경우 집계", "라이브 판매 앱 운영팀", "설치, 첫 실행, 확인된 후속 행동", "운영체제별 스토어와 전환 추적 연동을 검수해요.", ["mission", "brand"], "channels"],
};

export function adProductGuide(id: string): ProductGuide | null {
  const row = guides[id];
  if (!row) return null;
  const [billing, format, example, audience, metrics, condition, related, image] = row;
  return { billing, format, example, audience, metrics, condition, related, image };
}
