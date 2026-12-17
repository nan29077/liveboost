import type { Metadata } from "next";
import { headers } from "next/headers";
import { SiteExperience } from "@/components/site-experience";
import { shareCard, shareMetadataBase } from "@/lib/share-metadata";
import "./styles.css";
import "./app.css";
import "./public.css";
import "./service.css";
import "./theme.css";

const description = "라이브부스트는 라이브커머스 셀러의 광고 집행을 돕습니다. 방송 예고, 당일 유입, 구매 유도까지 방송 일정에 맞춰 광고를 신청하고 성과를 확인하세요.";
const shareTitle = "라이브부스트 | 라이브커머스 셀러의 방송 광고";

export async function generateMetadata(): Promise<Metadata> {
  const host = (await headers()).get("host");
  return {
    metadataBase: shareMetadataBase(host),
    title: { default: "라이브부스트 | 라이브커머스 셀러 전용 광고", template: "%s | 라이브부스트" },
    description,
    ...shareCard(shareTitle, description),
  };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ko" data-scroll-behavior="smooth"><body><SiteExperience>{children}</SiteExperience></body></html>;
}
