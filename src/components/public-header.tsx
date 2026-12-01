"use client";

import Link from "next/link";
import { ChevronDown, Menu, X } from "lucide-react";
import { useCallback, useEffect, useRef } from "react";
import { productNavigation } from "@/lib/public-guide";
import { Brand } from "./brand";

export function PublicHeader({ current }: { current: string }) {
  const header = useRef<HTMLElement>(null);
  const mobileMenu = useRef<HTMLDetailsElement>(null);
  const products = useRef<HTMLDetailsElement>(null);
  const menuToggle = useRef<HTMLElement>(null);
  const productToggle = useRef<HTMLElement>(null);

  const close = useCallback(() => {
    mobileMenu.current?.removeAttribute("open");
    products.current?.removeAttribute("open");
  }, []);

  useEffect(() => {
    function outside(event: PointerEvent) {
      if ((mobileMenu.current?.open || products.current?.open) &&
          event.target instanceof Node && !header.current?.contains(event.target)) close();
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (products.current?.open) {
        products.current.open = false;
        productToggle.current?.focus();
      } else if (mobileMenu.current?.open) {
        mobileMenu.current.open = false;
        menuToggle.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [close]);

  return <header className="public-header" ref={header}>
    <div onClick={close} className="public-brand"><Brand href={current === "/" ? "#intro" : "/"} /></div>
    <nav className="public-navigation" id="public-navigation" aria-label="서비스 메뉴">
      {current === "/" ? <a href="#intro" aria-current="page" onClick={close}>서비스 소개</a> : <Link href="/" onClick={close}>서비스 소개</Link>}
      <details className="public-product-menu" ref={products} suppressHydrationWarning>
        <summary ref={productToggle} aria-controls="public-products" data-current={current.startsWith("/products")}>
          광고 상품 <ChevronDown size={16} aria-hidden />
        </summary>
        <ul id="public-products" className="public-submenu" data-guide-menu>
          {productNavigation.map(({ href, title, hint }) => <li key={href}>
            <Link href={href} aria-current={current === href ? "page" : undefined} onClick={close}><strong>{title}</strong><span>{hint}</span></Link>
          </li>)}
        </ul>
      </details>
      <Link href="/guide/platforms" aria-current={current === "/guide/platforms" ? "page" : undefined} onClick={close}>방송 플랫폼</Link>
      <Link href="/calculator" onClick={close}>성과 계산기</Link>
      <Link href="/login" className="public-mobile-login" onClick={close}>셀러 로그인</Link>
    </nav>
    <div className="public-account">
      <Link href="/login" className="public-desktop-login" onClick={close}>로그인</Link>
      <Link className="button primary compact" href="/signup" onClick={close}>셀러 가입</Link>
      <details className="public-menu-switch" ref={mobileMenu} suppressHydrationWarning onToggle={(event) => {
        if (!event.currentTarget.open) products.current?.removeAttribute("open");
      }}>
        <summary className="public-menu-toggle" ref={menuToggle} aria-label="메뉴" aria-controls="public-navigation">
          <Menu size={24} aria-hidden className="public-menu-open-icon" />
          <X size={24} aria-hidden className="public-menu-close-icon" />
        </summary>
      </details>
    </div>
  </header>;
}
