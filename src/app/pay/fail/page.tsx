import { PayResult } from "@/components/pay";

export const metadata = { title: "결제 실패" };

export default async function PayFail({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const params = Object.fromEntries(["code", "message", "orderId"].map((key) => [key, typeof query[key] === "string" ? (query[key] as string).slice(0, 200) : ""]));
  return <PayResult kind="fail" params={params} />;
}
