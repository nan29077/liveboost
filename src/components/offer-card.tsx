import Link from "next/link";
import { Bell, Layers3, Radio, Repeat2, ShoppingCart, Sparkles, Star, Ticket, Video } from "lucide-react";
import { number, offerPrice, type Offer } from "@/lib/catalog";

const icons = { radio: Radio, bell: Bell, video: Video, ticket: Ticket, sparkles: Sparkles, cart: ShoppingCart, repeat: Repeat2, star: Star, layers: Layers3 };

export function OfferCard({ offer, heading: Heading = "h2", detail = false }: { offer: Offer & { enabled?: boolean }; heading?: "h2" | "h3"; detail?: boolean }) {
  const Icon = icons[offer.icon as keyof typeof icons];
  const action = detail ? "상품 상세" : offer.price === null ? "견적 신청" : "신청하기";
  return <article className="card offer-card">
    <span className={`offer-icon ${offer.color}`}><Icon size={22} aria-hidden /></span>
    <span className="offer-category">{offer.category} · {offer.label}</span>
    <Heading>{offer.name}</Heading>
    <p>{offer.description}</p>
    {offer.includes && <ul>{offer.includes.map((value) => <li key={value}>{value}</li>)}</ul>}
    <div className="offer-outcome">{offer.clicks ? `광고 클릭 ${number(offer.clicks)}회 목표` : offer.outcome}</div>
    <div className="offer-bottom"><strong>{offer.enabled === false ? offer.consultation ? "상담 접수" : "신청 일시중지" : offerPrice(offer)}</strong>
      <Link href={detail ? `/products/ads/${offer.id}` : `/apply/${offer.id}`} aria-label={`${offer.name} ${action}`} className="button soft compact">{action}</Link>
    </div>
  </article>;
}
