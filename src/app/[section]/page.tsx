import { notFound, redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { AccountForm } from "@/components/account";
import { SellerCenter } from "@/components/seller-center";
import { safeAccountNext, sections, type Section } from "@/lib/workspace";
import { sessionAccount, testToolsEnabled } from "@/lib/store";
import { cookieName, isLocalHost } from "@/lib/http";
import { previewHostEnabled, withHostData } from "@/lib/preview";

const titles: Record<string, string> = {
  login: "로그인", signup: "라이브셀러 가입", "agency-signup": "에이전시 가입",
  dashboard: "대시보드", wallet: "충전금 · 결제", catalog: "광고 상품", membership: "월정액 슬롯", apply: "광고 신청",
  schedule: "내 광고 · 성과", calculator: "광고 효율 계산기", profile: "내 정보", channels: "방송 채널",
};

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  return { title: Object.hasOwn(titles, section) ? titles[section] : "페이지를 찾을 수 없어요" };
}

const one = (value: string | string[] | undefined) => typeof value === "string" ? value : undefined;

export default async function SectionPage({
  params, searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { section } = await params;
  const query = await searchParams;
  const host = (await headers()).get("host");
  if (section === "operations") redirect("/admin/campaigns");
  if (section === "signup" || section === "login" || section === "agency-signup") {
    const next = safeAccountNext(one(query.next));
    const preview = previewHostEnabled(host);
    if (preview && section !== "login") redirect(`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
    const testTools = testToolsEnabled() && (isLocalHost(host) || preview);
    // 개발 서버인데 등록되지 않은 주소(예: 새로 바뀐 터널 주소)로 접속하면 테스트 버튼이 숨겨지므로 이유를 알려 줍니다.
    const testToolsBlockedHost = section === "login" && !testTools && testToolsEnabled() && process.env.NODE_ENV === "development" ? host : null;
    return <AccountForm signup={section !== "login"} agencySignup={section === "agency-signup"} next={next} authFailed={query.authError === "1"}
      testTools={testTools} testToolsBlockedHost={testToolsBlockedHost} previewOnly={preview} />;
  }
  if (!sections.includes(section as Section)) notFound();
  const token = (await cookies()).get(cookieName)?.value;
  if (["wallet", "apply", "dashboard", "profile", "schedule"].includes(section) && withHostData(host, () => sessionAccount(token)?.role) === "agency") {
    const paths = { wallet: "/agency/wallet", apply: "/agency/apply", dashboard: "/agency", profile: "/agency/profile", schedule: "/agency/campaigns" } as const;
    const key = section === "wallet" ? "amount" : section === "apply" ? "offer" : "campaign";
    const value = ["wallet", "apply", "schedule"].includes(section) ? one(query[key]) : undefined;
    redirect(paths[section as keyof typeof paths] + (value ? `?${key}=${encodeURIComponent(value)}` : ""));
  }
  return <SellerCenter section={section as Section} initialOffer={one(query.offer)} initialChannel={one(query.channel)} amount={one(query.amount)} filter={one(query.filter)} campaignId={one(query.campaign)} />;
}
