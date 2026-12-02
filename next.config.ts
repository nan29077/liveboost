import type { NextConfig } from "next";

const previewUrl = process.env.LIVEBOOST_PREVIEW_URL;
const previewOrigin = previewUrl && URL.canParse(previewUrl) ? new URL(previewUrl) : null;
const previewHost = previewOrigin?.protocol === "https:" && !previewOrigin.username && !previewOrigin.password &&
  !previewOrigin.hostname.includes("*") ? previewOrigin.hostname : null;

const config: NextConfig = {
  agentRules: false,
  devIndicators: false,
  // Quick Tunnel 주소는 재시작마다 바뀌므로 같은 종류의 주소를 모두 허용합니다(개발 서버 전용 설정).
  allowedDevOrigins: previewHost ? (previewHost.endsWith(".trycloudflare.com") ? [previewHost, "*.trycloudflare.com"] : [previewHost]) : [],
  // 카카오톡 등 링크 수집기가 첫 HTML의 head에서 공유 정보를 읽을 수 있게 합니다.
  htmlLimitedBots: /.*/,
};

export default config;
