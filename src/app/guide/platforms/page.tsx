import type { Metadata } from "next";
import Link from "next/link";
import { Radio, Smartphone, Store } from "lucide-react";
import { platforms } from "@/lib/catalog";
import { GuidePage } from "@/components/product-guide";

export const metadata: Metadata = { title: "광고 신청에 등록할 방송 플랫폼" };
const independent = new Set(["셀러브릭스", "자사몰·자체 송출", "기타"]);
const social = /YouTube|TikTok|Facebook|Instagram|치지직|SOOP/;
const groups = [
  { name: "쇼핑 라이브", Icon: Store, filter: (name: string) => !independent.has(name) && !social.test(name) },
  { name: "소셜·영상 라이브", Icon: Smartphone, filter: (name: string) => social.test(name) },
  { name: "자체 방송과 기타", Icon: Radio, filter: (name: string) => independent.has(name) },
];

export default function Platforms() {
  return <GuidePage path="/guide/platforms" title="지금 쓰는 방송 채널로 광고를 시작하세요" label="라이브커머스 광고 · 방송 플랫폼" image="channels"
    description="광고를 신청할 때 고객에게 안내할 방송이나 상품 페이지를 지정할 수 있어요. 가입할 때 이용 중인 플랫폼을 여러 개 선택할 수 있어요.">
    <div className="guide-category-layout platform-guide-body">{groups.map(({ name, Icon, filter }) => <section className="card guide-platform-group" key={name}>
      <span className="offer-icon blue"><Icon aria-hidden size={23} /></span><h2>{name}</h2><ul>{platforms.filter(filter).map((platform) => <li key={platform}>{platform}</li>)}</ul>
    </section>)}</div>
    <p className="guide-note">목록에 없는 채널은 가입할 때 ‘기타’를 선택해 직접 입력하세요. 신청한 광고는 방송·상품 주소와 매체 조건을 검토한 뒤 집행 가능 여부를 확인해요.</p>
    <section className="card guide-footer-cta"><div><h2>홍보할 방송 채널을 등록하세요</h2><p>여러 채널을 운영한다면 한 계정에 저장하고 광고 신청할 때 필요한 채널을 선택하세요.</p></div><Link className="button primary" href="/signup">라이브셀러로 가입하기</Link></section>
  </GuidePage>;
}
