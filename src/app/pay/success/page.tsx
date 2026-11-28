import { PayResult } from "@/components/pay";

export const metadata = { title: "결제 결과" };

export default async function PaySuccess({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const params = Object.fromEntries(["paymentKey", "orderId", "amount"].map((key) => [key, typeof query[key] === "string" ? query[key] as string : ""]));
  return <PayResult kind="success" params={params} />;
}
