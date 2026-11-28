import type { Metadata } from "next";
import "./styles.css";

export const metadata: Metadata = {
  title: { default: "라이브부스트 | 라이브커머스 광고", template: "%s | 라이브부스트" },
  description: "라이브 방송을 알리고 구매 고객과 연결하세요. 방송별 광고부터 월정액 슬롯까지 라이브부스트에서.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ko" data-scroll-behavior="smooth"><body>{children}</body></html>;
}
