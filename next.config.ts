import type { NextConfig } from "next";

const config: NextConfig = {
  agentRules: false,
  devIndicators: false,
  // 카카오톡 등 링크 수집기가 첫 HTML의 head에서 공유 정보를 읽을 수 있게 합니다.
  htmlLimitedBots: /.*/,
};

export default config;
