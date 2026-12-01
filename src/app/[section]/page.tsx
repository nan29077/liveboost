import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import { AccountForm } from "@/components/account";
import { SellerCenter } from "@/components/seller-center";
import { adminTabs, agencyTabs, sections, type Section } from "@/lib/workspace";
import { sessionAccount, testToolsEnabled } from "@/lib/store";
import { cookieName } from "@/lib/http";

const one = (value: string | string[] | undefined) => typeof value === "string" ? value : undefined;

export default async function SectionPage({
  params, searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { section } = await params;
  const query = await searchParams;
  if (section === "operations") redirect("/admin/campaigns");
  if (section === "signup" || section === "login" || section === "agency-signup") {
    const next = one(query.next);
    const safe = next && (/^\/(dashboard|wallet|membership|schedule|profile|channels|apply(?:(?:\?offer=|\/)[a-z-]+)?)$/.test(next) ||
      /^\/agency\/apply\?offer=[a-z-]+$/.test(next) ||
      next === "/admin" || next === "/agency" || adminTabs.some((tab) => next === `/admin/${tab}`) || agencyTabs.some((tab) => next === `/agency/${tab}`));
    return <AccountForm signup={section !== "login"} agencySignup={section === "agency-signup"} next={safe ? next : ""} testTools={testToolsEnabled()} />;
  }
  if (!sections.includes(section as Section)) notFound();
  if (["wallet", "apply", "dashboard", "profile", "schedule"].includes(section) && sessionAccount((await cookies()).get(cookieName)?.value)?.role === "agency") {
    const paths = { wallet: "/agency/wallet", apply: "/agency/apply", dashboard: "/agency", profile: "/agency/profile", schedule: "/agency/campaigns" } as const;
    const key = section === "wallet" ? "amount" : section === "apply" ? "offer" : "campaign";
    const value = ["wallet", "apply", "schedule"].includes(section) ? one(query[key]) : undefined;
    redirect(paths[section as keyof typeof paths] + (value ? `?${key}=${encodeURIComponent(value)}` : ""));
  }
  return <SellerCenter section={section as Section} initialOffer={one(query.offer)} initialChannel={one(query.channel)} amount={one(query.amount)} filter={one(query.filter)} campaignId={one(query.campaign)} />;
}
