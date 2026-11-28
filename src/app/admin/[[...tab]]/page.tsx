import { notFound } from "next/navigation";
import { AdminCenter } from "@/components/admin-center";
import { adminTabs, type AdminTab } from "@/lib/workspace";

export const metadata = { title: "최고관리자" };

export default async function AdminPage({ params }: { params: Promise<{ tab?: string[] }> }) {
  const { tab } = await params;
  const current = tab?.[0] ?? "overview";
  if ((tab && tab.length > 1) || !adminTabs.includes(current as AdminTab)) notFound();
  return <AdminCenter tab={current as AdminTab} />;
}
