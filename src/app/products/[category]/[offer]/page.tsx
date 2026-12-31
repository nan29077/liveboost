import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { GuidePage } from "@/components/product-guide";
import { adProductGuide } from "@/lib/ad-products";
import { currentCatalog, findOffer, number, offerPrice } from "@/lib/catalog";
import { catalogSettings } from "@/lib/catalog-store";
import { withHostData } from "@/lib/preview";

export async function generateMetadata({ params }: { params: Promise<{ category: string; offer: string }> }) {
  const offer = findOffer((await params).offer);
  return offer ? { title: offer.name, description: offer.description } : {};
}

export default async function AdProductPage({ params }: { params: Promise<{ category: string; offer: string }> }) {
  const { category, offer: id } = await params;
  if (category !== "ads") notFound();
  const catalog = withHostData((await headers()).get("host"), () => currentCatalog(catalogSettings(), true));
  const offer = catalog.offers.find((item) => item.id === id);
  const guide = adProductGuide(id);
  if (!offer || !guide) notFound();
  const related = [...catalog.offers, ...catalog.packages].filter((item) => guide.related.includes(item.id));
  return <GuidePage path="/products/ads" label={offer.label} title={offer.name} description={offer.description} image={guide.image}>
    <section className="guide-section">
      <div className="card panel stack">
        <h2>내 방송에 적용할 광고와 집행 조건</h2>
        <dl className="receipt">
          <div><dt>광고 목표</dt><dd>{offer.outcome}</dd></div>
          <div><dt>노출 형식</dt><dd>{guide.format}</dd></div>
          <div><dt>노출 예시</dt><dd>{guide.example}</dd></div>
          <div><dt>과금 방식</dt><dd>{guide.billing}</dd></div>
          <div><dt>가격 및 수량</dt><dd>{offer.enabled ? `${offerPrice(offer)} · ${offer.minQuantity === offer.maxQuantity ? number(offer.minQuantity) : `${number(offer.minQuantity)}~${number(offer.maxQuantity)}`}개` : offer.consultation ? "상담 접수 · 집행 조건 협의" : "신청 일시중지"}</dd></div>
          <div><dt>추천 대상</dt><dd>{guide.audience}</dd></div>
          <div><dt>확인할 성과 지표</dt><dd>{guide.metrics}</dd></div>
        </dl>
        <p>노출 예시는 가상의 집행 구성입니다. 성과는 확인된 지표가 수집되면 표시되며, 방문·구매·매출을 보장하지 않습니다.</p>
        <p className="guide-note">{guide.condition}</p>
        <p>방송 일정과 광고 소재를 제출하면 운영팀이 집행 조건을 검토해요. 이후 광고를 예약하고, 집행 결과를 셀러 센터에서 확인할 수 있어요.</p>
        <div className="button-row">
          {offer.enabled ? <Link href={`/apply/${offer.id}`} className="button primary">{offer.price === null ? "광고 견적 신청" : "광고 신청하기"}</Link>
            : <button type="button" className="button primary" {...{ commandfor: "liveboost-inquiry", command: "show-modal" }}>집행 상담하기</button>}
          <Link href="/products/ads" className="button soft">다른 광고 보기</Link>
        </div>
      </div>
    </section>
    {related.length > 0 && <section className="guide-section"><h2>관련 광고와 추천 패키지</h2><div className="button-row">
      {related.map((item) => <Link key={item.id} href={item.includes ? "/products/packages" : `/products/ads/${item.id}`} className="button soft">{item.name}</Link>)}
    </div></section>}
  </GuidePage>;
}
