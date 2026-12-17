import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { Brand } from "@/components/brand";
import { paymentMethodLabel } from "@/lib/payments/gateway";
import { mockReceipt } from "@/lib/payments/mock-gateway";
import { testToolsEnabled } from "@/lib/store";
import { isLocalHost } from "@/lib/http";

export const dynamic = "force-dynamic";
export const metadata = { title: "모의 영수증" };

const won = (value: number) => `${new Intl.NumberFormat("ko-KR").format(value)}원`;

export default async function Receipt({ searchParams }: { searchParams: Promise<{ key?: string }> }) {
  const { key } = await searchParams;
  if (!isLocalHost((await headers()).get("host")) || !testToolsEnabled() || typeof key !== "string") notFound();
  const row = mockReceipt(key);
  if (!row) notFound();
  return <div className="pay-screen light"><div className="pay-window result"><div className="pay-brand"><Brand /></div>
    <div className="pay-body stack"><h1>광고비 충전 매출전표 (모의)</h1>
      <dl className="receipt">
        <div><dt>주문번호</dt><dd className="mono">{row.orderId}</dd></div>
        <div><dt>상품</dt><dd>{row.orderName}</dd></div>
        <div><dt>결제 수단</dt><dd>{paymentMethodLabel[row.method]}</dd></div>
        <div><dt>결제 금액</dt><dd>{won(row.amount)}</dd></div>
        <div><dt>취소 금액</dt><dd>{won(row.cancelledAmount)}</dd></div>
        <div><dt>상태</dt><dd>{row.status}</dd></div>
      </dl>
      <p className="small-note">테스트용 영수증이며 법적 효력이 없어요.</p>
    </div></div></div>;
}
