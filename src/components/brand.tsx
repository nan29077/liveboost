import Link from "next/link";
import { Zap } from "lucide-react";

export function Brand() {
  return <Link className="brand" href="/" aria-label="라이브부스트 홈">
    <span className="brand-mark"><Zap size={20} fill="currentColor" strokeWidth={2.5} aria-hidden /></span>
    <span>LIVE<span>BOOST</span></span>
  </Link>;
}
