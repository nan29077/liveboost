"use client";

import Link from "next/link";
import { ChevronDown, Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { productNavigation } from "@/lib/public-guide";
import { Brand } from "./brand";

export function PublicHeader({ current }: { current: string }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [productsOpen, setProductsOpen] = useState(false);
  const header = useRef<HTMLElement>(null);
  const menuToggle = useRef<HTMLButtonElement>(null);
  const productToggle = useRef<HTMLButtonElement>(null);

  function close() {
    setMobileOpen(false);
    setProductsOpen(false);
  }

  useEffect(() => {
    if (!mobileOpen && !productsOpen) return;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !header.current?.contains(event.target)) close();
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (productsOpen) {
        setProductsOpen(false);
        productToggle.current?.focus();
      } else {
        setMobileOpen(false);
        menuToggle.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [mobileOpen, productsOpen]);

  return <header className="public-header" ref={header}>
    <div onClick={close} className="public-brand"><Brand href={current === "/" ? "#intro" : "/"} /></div>
    <nav className={`public-navigation${mobileOpen ? " is-open" : ""}`} id="public-navigation" aria-label="서비스 메뉴">
      {current === "/" ? <a href="#intro" aria-current="page" onClick={close}>서비스 소개</a> : <Link href="/" onClick={close}>서비스 소개</Link>}
      <div className="public-product-menu">
        <button type="button" ref={productToggle} aria-expanded={productsOpen} aria-controls="public-products" data-current={current.startsWith("/products")} onClick={() => setProductsOpen(!productsOpen)}>
          광고 상품 <ChevronDown size={16} aria-hidden />
        </button>
        <ul id="public-products" className="public-submenu" hidden={!productsOpen} data-guide-menu>
          {productNavigation.map(({ href, title, hint }) => <li key={href}>
            <Link href={href} aria-current={current === href ? "page" : undefined} onClick={close}><strong>{title}</strong><span>{hint}</span></Link>
          </li>)}
        </ul>
      </div>
      <Link href="/guide/platforms" aria-current={current === "/guide/platforms" ? "page" : undefined} onClick={close}>방송 플랫폼</Link>
      <Link href="/calculator" onClick={close}>성과 계산기</Link>
      <Link href="/login" className="public-mobile-login" onClick={close}>셀러 로그인</Link>
    </nav>
    <div className="public-account">
      <Link href="/login" className="public-desktop-login" onClick={close}>로그인</Link>
      <Link className="button primary compact" href="/signup" onClick={close}>셀러 가입</Link>
      <button type="button" className="public-menu-toggle" ref={menuToggle} aria-label={mobileOpen ? "메뉴 닫기" : "메뉴 열기"} aria-controls="public-navigation" aria-expanded={mobileOpen} onClick={() => mobileOpen ? close() : setMobileOpen(true)}>
        {mobileOpen ? <X size={24} aria-hidden /> : <Menu size={24} aria-hidden />}
      </button>
    </div>
  </header>;
}
