import Link from "next/link";
import { notFound } from "next/navigation";
import { publishedNotice } from "@/lib/site-content";
import { seoulTime } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export default async function NoticePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const notice = publishedNotice(id);
  if (!notice) notFound();
  return <>
    <Link className="inline-link notice-back" href="/information/notices">공지사항 목록</Link>
    <header className="page-heading"><div><h1>{notice.title}</h1><p>{notice.publishedAt && seoulTime(notice.publishedAt, { dateStyle: "long" })}</p></div></header>
    <article className="card panel information-card"><p className="service-prose">{notice.body}</p></article>
  </>;
}
