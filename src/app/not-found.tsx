import Link from "next/link";
import { SearchX } from "lucide-react";
import { Brand } from "@/components/brand";

export const metadata = { title: "페이지를 찾을 수 없어요" };

export default function NotFound() {
  return <div className="pay-screen light">
    <div className="pay-window result">
      <div className="pay-brand"><Brand /></div>
      <div className="pay-body center">
        <SearchX size={44} className="bad" aria-hidden />
        <h1>페이지를 찾을 수 없어요</h1>
        <p className="subtle">주소가 바뀌었거나 삭제된 페이지예요. 주소를 다시 확인해 주세요.</p>
        <div className="button-row center"><Link className="button primary" href="/">메인으로</Link><Link className="button soft" href="/dashboard">대시보드</Link></div>
      </div>
    </div>
  </div>;
}
