export const businessFields = {
  name: "상호", representative: "대표자", registration: "사업자등록번호", mailOrder: "통신판매업 신고번호",
  address: "사업장 주소", email: "고객지원 이메일", phone: "고객지원 전화",
} as const;
export type Business = Record<keyof typeof businessFields, string>;
export const emptyBusiness: Business = { name: "", representative: "", registration: "", mailOrder: "", address: "", email: "", phone: "" };

export const documentTitles = { terms: "이용약관", privacy: "개인정보처리방침" } as const;
export type DocumentKind = keyof typeof documentTitles;
export type SiteDocument = { kind: DocumentKind; draft: string; body: string | null; updatedAt: string | null; publishedAt: string | null };
export type Notice = { id: string; title: string; body: string; pinned: number; publishedAt: string | null; updatedAt: string; createdAt: string };
export type SiteSettings = { business: Business; documents: SiteDocument[]; notices: Notice[] };

export const categoryLabels = { ads: "광고 상품 · 집행", payment: "충전금 · 결제 · 환불", account: "가입 · 방송 채널", technical: "오류 · 사용 방법", other: "기타 · 제휴" } as const;
export const inquiryStatus = { new: "접수", working: "처리 중", answered: "답변 완료", closed: "종료" } as const;
export type InquiryCategory = keyof typeof categoryLabels;
export type InquiryStatus = keyof typeof inquiryStatus;
export type InquirySummary = {
  id: string; category: InquiryCategory; title: string; status: InquiryStatus; createdAt: string; updatedAt: string;
  name?: string; email?: string;
};
export type InquiryMessage = { number: number; author: "visitor" | "support" | "note"; body: string; createdAt: string };
export type Inquiry = InquirySummary & { messages: InquiryMessage[] };
export type InquiryInbox = { user: { name: string; email: string } | null; tickets: InquirySummary[] };
