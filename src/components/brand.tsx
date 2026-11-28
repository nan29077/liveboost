import Image from "next/image";
import Link from "next/link";

export function Brand({ href = "/" }: { href?: string }) {
  const Anchor = href.startsWith("#") ? "a" : Link;
  return <Anchor className="brand" href={href} aria-label="라이브부스트 홈">
    <Image src="/brand/mark-pastel.png" width={36} height={36} alt="" className="brand-mark" unoptimized />
    <span>LIVE<span>BOOST</span></span>
  </Anchor>;
}
