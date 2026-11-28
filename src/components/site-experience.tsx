"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { businessFields, emptyBusiness, type Business } from "@/lib/service-data";
import { serviceRequest } from "@/lib/service-client";
import { InquiryLauncher } from "./inquiry-launcher";

const BusinessContext = createContext<Business>(emptyBusiness);
const links = [
  ["/information/business", "사업자 정보"],
  ["/information/terms", "이용약관"],
  ["/information/privacy", "개인정보처리방침"],
  ["/information/notices", "공지사항"],
] as const;

export function BusinessDetails({ business }: { business: Business }) {
  return <dl className="business-details">
    {(Object.keys(businessFields) as (keyof Business)[]).filter((key) => business[key]).map((key) => <div key={key}>
      <dt>{businessFields[key]}</dt><dd>{key === "email" ? <a href={`mailto:${business[key]}`}>{business[key]}</a> : business[key]}</dd>
    </div>)}
  </dl>;
}

export function SiteFooter({ compact = false }: { compact?: boolean }) {
  const business = useContext(BusinessContext);
  return <footer className={compact ? "site-footer is-compact" : "site-footer"}>
    <div className="site-footer-inner">
      <div className="site-footer-line">
        <span className="site-footer-brand">{business.name || "라이브부스트"}{compact && business.registration && <small>사업자등록번호 {business.registration}</small>}</span>
        <nav aria-label="사업자 및 서비스 정보">{links.map(([href, name]) => <Link href={href} key={href}>{name}</Link>)}</nav>
      </div>
      {!compact && <BusinessDetails business={business} />}
    </div>
  </footer>;
}

export function SiteExperience({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [business, setBusiness] = useState(emptyBusiness);
  useEffect(() => {
    let current = true;
    const update = () => { void serviceRequest<{ business: Business }>().then((data) => {
      if (current) setBusiness(data.business);
    }).catch(() => {}); };
    update();
    window.addEventListener("liveboost:site-changed", update);
    return () => { current = false; window.removeEventListener("liveboost:site-changed", update); };
  }, [path]);

  return <BusinessContext.Provider value={business}>
    {children}
    {path !== "/" && <SiteFooter />}
    <InquiryLauncher />
  </BusinessContext.Provider>;
}
