import { notFound } from "next/navigation";
import { AgencyCenter } from "@/components/agency-center";
import { agencyTabs, type AgencyTab } from "@/lib/workspace";

export const metadata = { title: "에이전시 센터" };
export const dynamic = "force-dynamic";

export default async function AgencyPage({ params, searchParams }: {
  params: Promise<{ tab?: string[] }>; searchParams: Promise<{ amount?: string | string[]; offer?: string | string[]; campaign?: string | string[] }>;
}) {
  const { tab } = await params;
  const current = tab?.[0] ?? "overview";
  if ((tab && tab.length > 1) || !agencyTabs.includes(current as AgencyTab)) notFound();
  const { amount, offer, campaign } = await searchParams;
  const configured = process.env.LIVEBOOST_SITE_URL;
  const siteUrl = configured && URL.canParse(configured) ? new URL(configured).origin : "";
  return <AgencyCenter tab={current as AgencyTab} siteUrl={siteUrl === "null" ? "" : siteUrl}
    amount={typeof amount === "string" ? amount : undefined} offer={typeof offer === "string" ? offer : undefined} campaignId={typeof campaign === "string" ? campaign : undefined} />;
}
