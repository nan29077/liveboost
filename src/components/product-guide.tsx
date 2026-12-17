import Image from "next/image";
import Link from "next/link";
import { headers } from "next/headers";
import { Layers3, Radio, Ticket } from "lucide-react";
import { clickTargetPerSlot, currentCatalog, number, won, type Plan } from "@/lib/catalog";
import { catalogSettings } from "@/lib/catalog-store";
import { productNavigation } from "@/lib/public-guide";
import { withHostData } from "@/lib/preview";
import { OfferCard } from "./offer-card";
import { PublicHeader } from "./public-header";

export function GuidePage({ path, label, title, description, image, children }: {
  path: string; label: string; title: string; description: string; image: string; children: React.ReactNode;
}) {
  return <div className="public-site">
    <a className="skip" href="#guide-main">본문으로 이동</a>
    <PublicHeader current={path} />
    <main id="guide-main" className="public-site-main">
      <div className="guide-hero">
        <Image src={`/visuals/pastel/${image}.webp`} alt="" fill sizes="100vw" className="guide-hero-image" preload />
        <div className="public-container guide-hero-inner"><span className="guide-hero-label">{label}</span><h1>{title}</h1><p>{description}</p></div>
      </div>
      <div className="public-container">{children}</div>
    </main>
  </div>;
}

export const productPages = {
  all: { name: "광고 상품 전체", title: "내 방송에 맞는 광고를 찾아보세요", description: "방송 한 회차를 홍보할 개별 광고, 여러 단계를 묶은 방송 패키지, 정기 방송을 위한 월정액 슬롯을 비교해 보세요.", image: "products" },
  ads: { name: "개별 광고", title: "이번 방송에 필요한 광고부터", description: "특가 예고, 방송 당일 유입, 상품 구매 유도 중 이번 방송에 가장 필요한 목표를 정하고, 그에 맞는 광고를 신청하세요.", image: "hero" },
  packages: { name: "방송 패키지", title: "방송 전후 광고를 한 번에", description: "사전 알림, 숏폼, 쿠폰, 재방문 광고를 방송 목적에 맞게 묶었어요. 내 방송에 필요한 구성과 클릭 목표를 비교해 보세요.", image: "products" },
  membership: { name: "월정액 슬롯", title: "정기 방송 광고를 미리 준비하세요", description: "결제일부터 30일 동안 쓸 수 있는 광고 슬롯을 확보하고, 정기 방송과 특가 방송 일정에 맞춰 배정하세요.", image: "join" },
} as const;
export type ProductPage = keyof typeof productPages;

const choices = [
  { Icon: Radio, color: "blue", href: "/products/ads", name: "개별 광고", group: "offers", detail: "다가오는 방송의 특가 예고나 당일 유입처럼 한 가지 목표부터 준비하세요." },
  { Icon: Layers3, color: "violet", href: "/products/packages", name: "방송 패키지", group: "packages", detail: "방송 예고와 쿠폰, 종료 후 재방문 등 필요한 광고를 묶어서 신청하세요." },
  { Icon: Ticket, color: "green", href: "/products/membership", name: "월정액 슬롯", group: "plans", detail: "매주 방송한다면 여러 회차에 쓸 광고 슬롯을 미리 확보하세요." },
] as const;
const categories = [
  { name: "사전 홍보", detail: "방송 날짜와 특가 혜택을 먼저 알려 시작 전에 관심 고객을 모아요." },
  { name: "방송 유입", detail: "라이브가 시작되는 시간에 맞춰 방송이나 쇼핑 페이지 방문을 유도해요." },
  { name: "콘텐츠", detail: "쇼츠, 퀴즈, 실제 구매 후기처럼 상품을 이해하는 데 도움이 되는 소재를 활용해요." },
  { name: "구매 전환", detail: "방송 전용 혜택을 알리고 상품 구매나 재방문을 유도해요." },
  { name: "인지도·노출", detail: "희망 광고 지면과 시간대를 검토해 브랜드와 상품을 소개해요." },
];

function MonthlyPlans({ plans }: { plans: Plan[] }) {
  return <section className="guide-section">
    <header><h2>방송 일정에 맞는 요금제</h2><p>월 방송 횟수에 맞춰 슬롯을 선택하세요. 특가나 신상품 방송 한 회차에도 여러 슬롯을 배정할 수 있어요.</p></header>
    <div className="guide-plan-list">{plans.map((plan) => <article className="card plan-card" key={plan.id}>
      <span className="offer-icon blue"><Ticket size={22} aria-hidden /></span><h3>{plan.name}</h3>
      <p>{plan.description}</p><strong>{won(plan.price)} <small>/ 30일</small></strong>
      <ul><li>월 {plan.slots}개 슬롯</li><li>월 {number(plan.slots * clickTargetPerSlot)}회 광고 클릭 목표</li>{plan.benefits.map((benefit) => <li key={benefit}>{benefit}</li>)}</ul>
      <Link className="button soft full" href={`/membership#plan-${plan.id === "premium-plan" ? "premium" : plan.id}`} aria-label={`${plan.name} 셀러 센터에서 보기`}>셀러 센터에서 보기</Link>
    </article>)}</div>
  </section>;
}

export async function ProductGuide({ page }: { page: ProductPage }) {
  const settings = withHostData((await headers()).get("host"), () => catalogSettings());
  const catalog = currentCatalog(settings);
  const { packages, plans } = catalog;
  const offers = currentCatalog(settings, true).offers.filter((offer) => offer.enabled || offer.consultation);
  const { name, title, description, image } = productPages[page];
  const path = page === "all" ? "/products" : `/products/${page}`;
  return <GuidePage path={path} title={title} description={description} label={`라이브커머스 광고 · ${name}`} image={image}>
    <nav className="guide-tabs" aria-label="상품 유형">
      {productNavigation.map((item) => <Link href={item.href} key={item.href} aria-current={path === item.href ? "page" : undefined}>{item.title}</Link>)}
    </nav>
    {page === "all" && <>
      <div className="guide-category-layout">{choices.map(({ Icon, color, href, name, group, detail }) => <article className="card guide-choice" key={href}>
        <span className={`offer-icon ${color}`}><Icon size={23} aria-hidden /></span><h2>{name} {group === "offers" ? offers.length : catalog[group].length}종</h2><p>{detail}</p>
        <Link className="button soft" href={href}>{name} 보기</Link>
      </article>)}</div>
      <section className="card guide-footer-cta"><div><h2>다음 방송에 쓸 광고비를 계산해 보세요</h2><p>예산과 객단가, 예상 구매 전환율을 입력하면 예상 손익을 비교할 수 있어요.</p></div><Link className="button primary" href="/calculator">예상 손익 계산하기</Link></section>
    </>}
    {page === "ads" && categories.map(({ name, detail }) => {
      const matching = offers.filter((offer) => offer.category === name);
      return matching.length > 0 && <section className="guide-section" key={name}>
        <header><h2>{name}</h2><p>{detail}</p></header>
        <div className="guide-product-list">{matching.map((offer) => <OfferCard offer={offer} heading="h3" detail key={offer.id} />)}</div>
      </section>;
    })}
    {page === "packages" && packages.length > 0 && <section className="guide-section"><header><h2>라이브 방송 패키지 {packages.length}종</h2><p>첫 광고, 정기 방송, 구매 전환, 대형 행사에 맞춰 구성을 비교하세요.</p></header>
      <div className="guide-product-list">{packages.map((offer) => <OfferCard offer={offer} heading="h3" key={offer.id} />)}</div>
    </section>}
    {page === "membership" && plans.length > 0 && <MonthlyPlans plans={plans} />}
    {((page === "ads" && !offers.length) || (page === "packages" && !packages.length) || (page === "membership" && !plans.length))
      && <p className="guide-note">현재 신청할 수 있는 상품이 없어요.</p>}
    {page !== "all" && <p className="guide-note">광고 클릭 목표는 시청자 또는 구매자 수와 달라요.</p>}
  </GuidePage>;
}
