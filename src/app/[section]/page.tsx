import { notFound } from "next/navigation";
import { AccountForm } from "@/components/account";
import { SellerCenter } from "@/components/seller-center";
import { sections, type Section } from "@/lib/workspace";

export default async function SectionPage({
  params, searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<{ next?: string | string[]; offer?: string | string[] }>;
}) {
  const { section } = await params;
  const query = await searchParams;
  if (section === "signup" || section === "login") {
    const safe = typeof query.next === "string" && /^\/(dashboard|membership|apply(?:\?offer=[a-z-]+)?)$/.test(query.next);
    return <AccountForm signup={section === "signup"} next={safe ? String(query.next) : "/dashboard"} />;
  }
  if (!sections.includes(section as Section)) notFound();
  return <SellerCenter section={section as Section} initialOffer={typeof query.offer === "string" ? query.offer : undefined} />;
}
