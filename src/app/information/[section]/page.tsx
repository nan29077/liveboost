import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Pin } from "lucide-react";
import { BusinessDetails } from "@/components/site-experience";
import { documentTitles } from "@/lib/service-data";
import { businessInfo, publicNotices, publishedDocument } from "@/lib/site-content";
import { withHostData } from "@/lib/preview";
import { seoulTime } from "@/lib/workspace";

export const dynamic = "force-dynamic";
const names = { business: "사업자 정보", notices: "공지사항", ...documentTitles } as const;
const descriptions = {
  business: "라이브커머스 셀러의 방송 광고를 지원하는 라이브부스트의 운영 사업자 정보예요.",
  notices: "광고 상품, 신청 일정, 서비스 이용에 관한 공지사항을 확인하세요.",
  terms: "라이브부스트의 광고 서비스를 이용할 때 적용되는 약관이에요.",
  privacy: "광고 신청과 서비스 이용 과정에서 처리하는 개인정보에 관한 안내예요.",
} satisfies Record<keyof typeof names, string>;

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  return { title: names[section as keyof typeof names] ?? "서비스 정보" };
}

export default async function InformationPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!Object.hasOwn(names, section)) notFound();
  const key = section as keyof typeof names;
  const { business, notices, doc } = withHostData((await headers()).get("host"), () => ({
    business: section === "business" ? businessInfo() : null,
    notices: section === "notices" ? publicNotices() : null,
    doc: section === "terms" || section === "privacy" ? publishedDocument(section) : null,
  }));
  return <>
    <nav className="guide-tabs" aria-label="서비스 정보">{Object.entries(names).map(([key, name]) =>
      <Link key={key} href={`/information/${key}`} aria-current={section === key ? "page" : undefined}>{name}</Link>)}</nav>
    <header className="page-heading"><div><h1>{names[key]}</h1><p>{descriptions[key]}</p></div></header>
    {business ? <section className="card panel information-card">{Object.values(business).some(Boolean) ? <BusinessDetails business={business} /> : <p>아직 공개된 사업자 정보가 없어요.</p>}</section>
      : notices ? <section className="card panel information-card">
        {notices.length ? <ul className="public-notices">{notices.map((notice) => <li key={notice.id}>
          <Link href={`/information/notices/${notice.id}`}>
            <strong>{notice.pinned === 1 && <Pin size={16} aria-label="상단 고정" />}{notice.title}</strong>
            <time dateTime={notice.publishedAt ?? undefined}>{notice.publishedAt && seoulTime(notice.publishedAt, { dateStyle: "medium" })}</time>
          </Link>
        </li>)}</ul> : <p>게시된 공지사항이 없어요.</p>}
      </section>
      : <article className="card panel information-card">
        {doc ? <><p className="subtle">게시일 {seoulTime(doc.publishedAt, { dateStyle: "long" })}</p><p className="service-prose">{doc.body}</p></> : <p>아직 공개된 문서가 없어요.</p>}
      </article>}
  </>;
}
