import type { Metadata } from "next";
import { headers } from "next/headers";
import { SiteExperience } from "@/components/site-experience";
import { shareCard, shareMetadataBase } from "@/lib/share-metadata";
import "./styles.css";
import "./app.css";
import "./public.css";
import "./service.css";
import "./theme.css";

const description = "라이브커머스 셀러 전용 광고 플랫폼. 방송 예고부터 방송 당일 시청자 유입까지, 내 방송 일정과 판매 목표에 맞는 광고를 찾아보세요.";
const shareTitle = "라이브부스트 | 내 라이브에, 쇼핑할 고객을";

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
