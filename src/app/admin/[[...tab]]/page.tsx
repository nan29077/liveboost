import { notFound } from "next/navigation";
import { AdminCenter } from "@/components/admin-center";
import { adminTabs, type AdminTab } from "@/lib/workspace";

export const metadata = { title: "최고관리자" };

export default async function AdminPage({ params, searchParams }: {
  params: Promise<{ tab?: string[] }>;
  searchParams: Promise<{ filter?: string | string[]; seller?: string | string[] }>;
}) {
  const { tab } = await params;
  const current = tab?.[0] ?? "overview";
  if (!adminTabs.includes(current as AdminTab) || (tab && (tab.length > 2 || (tab.length === 2 && current !== "sellers" && current !== "agencies")))) notFound();
  const { filter, seller } = await searchParams;
  return <AdminCenter tab={current as AdminTab} filter={typeof filter === "string" ? filter : undefined} sellerId={typeof seller === "string" ? seller : undefined} memberId={tab?.[1]} />;
}
