import type { NextConfig } from "next";

const previewUrl = process.env.LIVEBOOST_PREVIEW_URL;
const previewOrigin = previewUrl && URL.canParse(previewUrl) ? new URL(previewUrl) : null;
const previewHost = previewOrigin?.protocol === "https:" && !previewOrigin.username && !previewOrigin.password &&
  !previewOrigin.hostname.includes("*") ? previewOrigin.hostname : null;

const config: NextConfig = {
  agentRules: false,
  devIndicators: false,
  allowedDevOrigins: previewHost ? [previewHost] : [],
  // 카카오톡 등 링크 수집기가 첫 HTML의 head에서 공유 정보를 읽을 수 있게 합니다.
  htmlLimitedBots: /.*/,
};

export default config;
