import type { Metadata } from "next";
import Link from "next/link";
import { Radio, Smartphone, Store } from "lucide-react";
import { platforms } from "@/lib/catalog";
import { GuidePage } from "@/components/product-guide";

export const metadata: Metadata = { title: "라이브 방송 플랫폼 안내" };
const independent = new Set(["셀러브릭스", "자사몰·자체 송출", "기타"]);
const social = /YouTube|TikTok|Facebook|Instagram|치지직|SOOP/;
const groups = [
  { name: "쇼핑 라이브", Icon: Store, filter: (name: string) => !independent.has(name) && !social.test(name) },
  { name: "소셜·영상 라이브", Icon: Smartphone, filter: (name: string) => social.test(name) },
  { name: "자체 방송과 기타", Icon: Radio, filter: (name: string) => independent.has(name) },
];

export default function Platforms() {
  return <GuidePage path="/guide/platforms" title="지금 방송하는 채널에서 시작하세요" label="라이브셀러 방송 플랫폼" image="channels"
    description="가입할 때 방송 중인 플랫폼을 모두 등록하세요. 목록에 없는 채널도 기타를 선택해 이름을 직접 입력할 수 있어요.">
    <div className="guide-category-layout platform-guide-body">{groups.map(({ name, Icon, filter }) => <section className="card guide-platform-group" key={name}>
      <span className="offer-icon blue"><Icon aria-hidden size={23} /></span><h2>{name}</h2><ul>{platforms.filter(filter).map((platform) => <li key={platform}>{platform}</li>)}</ul>
    </section>)}</div>
    <p className="guide-note">목록의 플랫폼은 가입 시 등록할 수 있어요. 실제 광고는 방송·쇼핑 주소와 매체 조건을 검수한 뒤 집행 가능 여부를 확인해요.</p>
    <section className="card guide-footer-cta"><div><h2>내 방송을 라이브부스트에 등록하세요</h2><p>채널이 여러 개라면 한 계정에 함께 등록할 수 있어요.</p></div><Link className="button primary" href="/signup">라이브셀러로 가입하기</Link></section>
  </GuidePage>;
}
