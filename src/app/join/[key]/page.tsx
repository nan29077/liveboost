import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AccountForm } from "@/components/account";
import { shareCard } from "@/lib/share-metadata";
import { agencyInvitation, testToolsEnabled } from "@/lib/store";
import { previewHostEnabled } from "@/lib/preview";

const description = "초대한 에이전시의 소속 셀러로 가입하고, 방송 일정에 맞춰 광고를 준비하고 집행 결과를 확인하세요.";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "에이전시 초대 · 셀러 가입",
  description,
  robots: { index: false, follow: false },
  ...shareCard("라이브부스트 에이전시 초대", description),
};

export default async function InvitationPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ authError?: string }> }) {
  if (previewHostEnabled((await headers()).get("host"))) redirect("/login");
  const { key } = await params;
  const invite = agencyInvitation(key);
  if (!invite) notFound();
  return <AccountForm signup next="/dashboard" authFailed={(await searchParams).authError === "1"} testTools={testToolsEnabled()} invite={{ key, name: invite.name, code: invite.code }} />;
}
