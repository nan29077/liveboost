import { notFound, redirect } from "next/navigation";
import { AccountForm } from "@/components/account";
import { SellerCenter } from "@/components/seller-center";
import { adminTabs, sections, type Section } from "@/lib/workspace";
import { testToolsEnabled } from "@/lib/store";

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
  if (section === "signup" || section === "login") {
    const next = one(query.next);
    const safe = next && (/^\/(dashboard|wallet|membership|schedule|profile|channels|apply(?:\?offer=[a-z-]+)?)$/.test(next) ||
      next === "/admin" || adminTabs.some((tab) => next === `/admin/${tab}`));
    return <AccountForm signup={section === "signup"} next={safe ? next : ""} testTools={testToolsEnabled()} />;
  }
  if (!sections.includes(section as Section)) notFound();
  return <SellerCenter section={section as Section} initialOffer={one(query.offer)} initialChannel={one(query.channel)} amount={one(query.amount)} filter={one(query.filter)} />;
}
