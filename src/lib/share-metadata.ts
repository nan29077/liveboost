import type { Metadata } from "next";

const quickTunnelHost = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.trycloudflare\.com$/i;
const shareImage = {
  url: "/brand/share-pastel.jpg",
  type: "image/jpeg",
  width: 1200,
  height: 630,
  alt: "연분홍과 하늘색 배경에서 상품을 소개하는 라이브셀러와 라이브부스트 로고",
};

export function shareMetadataBase(host: string | null): URL {
  const configured = process.env.LIVEBOOST_SITE_URL;
  if (configured && URL.canParse(configured)) {
    const url = new URL(configured);
    if (url.protocol === "https:" || url.protocol === "http:") return new URL(url.origin);
  }

  if (host && quickTunnelHost.test(host)) return new URL(`https://${host}`);
  return new URL("http://127.0.0.1:3095");
}

export function shareCard(title: string, description: string): Pick<Metadata, "openGraph" | "twitter"> {
  return {
    openGraph: { type: "website", locale: "ko_KR", siteName: "라이브부스트", title, description, images: [shareImage] },
    twitter: { card: "summary_large_image", title, description, images: [shareImage] },
  };
}
