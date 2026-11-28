import { notFound, redirect } from "next/navigation";
import { AccountForm } from "@/components/account";
import { SellerCenter } from "@/components/seller-center";
import { sections, type Section } from "@/lib/workspace";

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
    const safe = next && /^\/(dashboard|wallet|membership|schedule|admin|apply(?:\?offer=[a-z-]+)?)$/.test(next);
    return <AccountForm signup={section === "signup"} next={safe ? next : ""} />;
  }
  if (!sections.includes(section as Section)) notFound();
  return <SellerCenter section={section as Section} initialOffer={one(query.offer)} amount={one(query.amount)} />;
}
