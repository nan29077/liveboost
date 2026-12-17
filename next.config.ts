import type { NextConfig } from "next";

const previewUrl = process.env.LIVEBOOST_PREVIEW_URL;
const previewOrigin = previewUrl && URL.canParse(previewUrl) ? new URL(previewUrl) : null;
const previewHost = previewOrigin?.protocol === "https:" && !previewOrigin.username && !previewOrigin.password &&
  !previewOrigin.hostname.includes("*") ? previewOrigin.hostname : null;

const config: NextConfig = {
  agentRules: false,
  devIndicators: false,
  // 응답 헤더에 사용 중인 프레임워크(Next.js)를 드러내지 않습니다.
  poweredByHeader: false,
  // Quick Tunnel 주소는 재시작마다 바뀌므로 같은 종류의 주소를 모두 허용합니다(개발 서버 전용 설정).
  allowedDevOrigins: previewHost ? (previewHost.endsWith(".trycloudflare.com") ? [previewHost, "*.trycloudflare.com"] : [previewHost]) : [],
  // 카카오톡 등 링크 수집기가 첫 HTML의 head에서 공유 정보를 읽을 수 있게 합니다.
  htmlLimitedBots: /.*/,
  // 다른 사이트가 화면을 몰래 감싸거나(클릭재킹) 파일 형식을 속이는 것을 막는 기본 보안 헤더입니다.
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        // 다른 사이트의 iframe 삽입, <base> 주소 바꿔치기, 플러그인 실행을 막습니다(화면 스크립트에는 영향 없음).
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
        // HTTPS로 접속한 브라우저가 이후에도 HTTPS로만 접속하게 합니다(http://127.0.0.1 로컬 접속에는 적용되지 않음).
        { key: "Strict-Transport-Security", value: "max-age=31536000" },
      ],
    }];
  },
};

export default config;
