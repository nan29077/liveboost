import { notFound } from "next/navigation";
import { AccountForm } from "@/components/account";
import { shareCard } from "@/lib/share-metadata";
import { agencyInvitation, testToolsEnabled } from "@/lib/store";

const description = "초대한 에이전시의 소속 셀러로 가입하고 방송 광고를 함께 준비하세요.";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "에이전시 초대 · 셀러 가입",
  description,
  robots: { index: false, follow: false },
  ...shareCard("라이브부스트 에이전시 초대", description),
};

export default async function InvitationPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const invite = agencyInvitation(key);
  if (!invite) notFound();
  return <AccountForm signup next="/dashboard" testTools={testToolsEnabled()} invite={{ key, name: invite.name, code: invite.code }} />;
}
