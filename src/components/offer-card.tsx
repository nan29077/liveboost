import Link from "next/link";
import { Bell, Layers3, Radio, Repeat2, ShoppingCart, Sparkles, Star, Ticket, Video } from "lucide-react";
import { number, offerPrice, type Offer } from "@/lib/catalog";

const icons = { radio: Radio, bell: Bell, video: Video, ticket: Ticket, sparkles: Sparkles, cart: ShoppingCart, repeat: Repeat2, star: Star, layers: Layers3 };

export function OfferCard({ offer, heading: Heading = "h2" }: { offer: Offer; heading?: "h2" | "h3" }) {
  const Icon = icons[offer.icon as keyof typeof icons];
  return <article className="card offer-card">
    <span className={`offer-icon ${offer.color}`}><Icon size={22} aria-hidden /></span>
    <span className="offer-category">{offer.category} · {offer.label}</span>
    <Heading>{offer.name}</Heading>
    <p>{offer.description}</p>
    {offer.includes && <ul>{offer.includes.map((value) => <li key={value}>{value}</li>)}</ul>}
    <div className="offer-outcome">{offer.clicks ? `광고 클릭 ${number(offer.clicks)}회 목표` : offer.outcome}</div>
    <div className="offer-bottom"><strong>{offerPrice(offer)}</strong><Link href={`/apply?offer=${offer.id}`} aria-label={`${offer.name} ${offer.price === null ? "견적 신청" : "신청하기"}`} className="button soft compact">{offer.price === null ? "견적 신청" : "신청하기"}</Link></div>
  </article>;
}
