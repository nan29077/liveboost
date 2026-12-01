import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { SellerCenter } from "@/components/seller-center";
import { findOffer } from "@/lib/catalog";
import { cookieName } from "@/lib/http";
import { sessionAccount } from "@/lib/store";
import { withHostData } from "@/lib/preview";

export default async function ApplicationPage({ params, searchParams }: {
  params: Promise<{ offer: string }>;
  searchParams: Promise<{ channel?: string | string[] }>;
}) {
  const { offer } = await params;
  if (offer !== "membership" && !findOffer(offer)) notFound();
  const { channel } = await searchParams;
  const [requestHeaders, requestCookies] = await Promise.all([headers(), cookies()]);
  if (withHostData(requestHeaders.get("host"), () => sessionAccount(requestCookies.get(cookieName)?.value)?.role) === "agency") {
    redirect(`/agency/apply?offer=${offer}`);
  }
  return <SellerCenter section="apply" initialOffer={offer} initialChannel={typeof channel === "string" ? channel : undefined} />;
}
