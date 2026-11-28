import { PublicHeader } from "@/components/public-header";

export default function InformationLayout({ children }: { children: React.ReactNode }) {
  return <div className="public-site"><PublicHeader current="/information" /><main className="information-main public-container">{children}</main></div>;
}
