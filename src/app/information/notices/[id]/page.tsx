import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { publishedNotice } from "@/lib/site-content";
import { withHostData } from "@/lib/preview";
import { seoulTime } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export default async function NoticePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const notice = withHostData((await headers()).get("host"), () => publishedNotice(id));
  if (!notice) notFound();
  return <>
    <Link className="inline-link notice-back" href="/information/notices">라이브부스트 공지사항 목록</Link>
    <header className="page-heading"><div><h1>{notice.title}</h1><p>{notice.publishedAt && seoulTime(notice.publishedAt, { dateStyle: "long" })}</p></div></header>
    <article className="card panel information-card"><p className="service-prose">{notice.body}</p></article>
  </>;
}
