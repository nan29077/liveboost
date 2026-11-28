import type { Metadata } from "next";
import { SiteExperience } from "@/components/site-experience";
import "./styles.css";
import "./app.css";
import "./public.css";
import "./service.css";
import "./theme.css";

const description = "라이브커머스 셀러 전용 광고 플랫폼. 방송 예고, 시청자 유입, 구매 전환 광고부터 월정액 슬롯까지 비교하세요.";
const shareTitle = "라이브부스트 | 라이브 방송에, 쇼핑 고객을";
const shareImage = { url: "/brand/share-pastel.jpg", width: 1200, height: 630, alt: "연분홍과 하늘색 배경에서 상품을 소개하는 라이브셀러와 라이브부스트 로고" };

export const metadata: Metadata = {
  metadataBase: new URL(process.env.LIVEBOOST_SITE_URL || "http://127.0.0.1:3095"),
  title: { default: "라이브부스트 | 라이브커머스 셀러 전용 광고", template: "%s | 라이브부스트" },
  description,
  openGraph: { type: "website", locale: "ko_KR", siteName: "라이브부스트", title: shareTitle, description, images: [shareImage] },
  twitter: { card: "summary_large_image", title: shareTitle, description, images: [shareImage] },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ko" data-scroll-behavior="smooth"><body><SiteExperience>{children}</SiteExperience></body></html>;
}
