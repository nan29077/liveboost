import { MockCheckout } from "@/components/pay";

export const metadata = { title: "모의 결제" };

export default async function MockPayPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return <MockCheckout token={typeof token === "string" ? token : ""} />;
}
