"use client";

import { getImageProps } from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, BarChart3, CalendarDays, Layers3, Radio } from "lucide-react";
import { PublicHeader } from "./public-header";
import { SiteFooter } from "./site-experience";

const chapters = [
  {
    id: "intro", nav: "서비스 소개", image: "hero", icon: Radio, label: "라이브커머스 셀러 전용 광고 플랫폼",
    lines: ["라이브 방송에,", "쇼핑 고객을."],
    description: "다음 라이브의 예고부터 방송 당일 유입까지. 방송 일정과 판매 목표에 맞는 광고로 내 상품을 더 많은 고객에게 소개하세요.",
    cta: "라이브셀러로 가입하기", href: "/signup", more: "광고 상품 전체 보기", moreHref: "/products",
  },
  {
    id: "channels", nav: "방송 플랫폼", image: "channels", icon: Radio, label: "여러 채널을 운영하는 라이브셀러",
    lines: ["방송은 익숙한 채널에서.", "홍보는 라이브부스트에서."],
    description: "그립, 클릭메이트, 네이버 쇼핑라이브, 유튜브 등. 지금 방송하는 채널을 등록하고 방송이나 쇼핑 페이지로 연결되는 광고를 신청하세요.",
    cta: "방송 플랫폼 확인하기", href: "/guide/platforms", more: "내 채널로 셀러 가입", moreHref: "/signup",
  },
  {
    id: "products", nav: "광고 상품", image: "products", icon: Layers3, label: "라이브 방송 전·중·후 광고",
    lines: ["방송 일정에 맞춰", "광고를 고르세요."],
    description: "사전 알림, 방송 당일 유입, 구매 전환까지. 한 회차에는 개별 광고나 패키지를, 정기 방송에는 월정액 슬롯을 비교해 보세요.",
    cta: "광고 상품 비교하기", href: "/products", more: "월정액 슬롯 보기", moreHref: "/products/membership",
  },
  {
    id: "results", nav: "광고 성과", image: "performance", icon: BarChart3, label: "라이브셀러를 위한 방송별 성과",
    lines: ["광고비를 쓰기 전에", "방송 손익부터 계산하세요."],
    description: "광고 예산과 객단가로 손익분기 전환율을 확인하세요. 집행 후에는 광고 클릭, 상품 방문, 구매를 각각 살펴 다음 방송의 예산을 정할 수 있어요.",
    cta: "라이브 광고 효과 계산하기", href: "/calculator", more: "셀러 센터 둘러보기", moreHref: "/dashboard",
  },
  {
    id: "start", nav: "셀러 가입", image: "join", icon: CalendarDays, label: "다음 방송을 준비하는 셀러라면",
    lines: ["내 라이브 일정이", "첫 광고의 시작."],
    description: "라이브셀러로 가입하고 방송 채널을 등록하세요. 다음 방송의 주소와 시작 시간을 입력하면 원하는 광고를 신청할 수 있어요.",
    cta: "라이브셀러로 가입하기", href: "/signup", more: "이미 셀러라면 로그인", moreHref: "/login",
  },
];

function ChapterArtwork({ image, first }: { image: string; first: boolean }) {
  const attributes = { alt: "", fill: true, loading: first ? "eager" : "lazy" } as const;
  const { props: desktop } = getImageProps({ ...attributes, sizes: "min(100vw, 150dvh, 1536px)", src: `/visuals/pastel/${image}.webp` });
  const { props: mobile } = getImageProps({ ...attributes, sizes: "min(100vw, 67dvh, 900px)", src: `/visuals/pastel/mobile/${image}.webp` });

  return <div className="chapter-art" aria-hidden="true">
    {["chapter-image", "chapter-backdrop"].map((layer) => <picture className={layer} key={layer}>
      <source media="(max-width: 700px), (max-width: 1024px) and (orientation: portrait)" srcSet={mobile.srcSet} sizes={mobile.sizes} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img {...desktop} fetchPriority={first && layer === "chapter-image" ? "high" : undefined} />
    </picture>)}
  </div>;
}

function canScrollInside(target: EventTarget | null, direction: number) {
  if (!(target instanceof Element)) return false;
  const area = target.closest<HTMLElement>(".chapter-inner");
  if (!area || area.scrollHeight <= area.clientHeight + 1) return false;
  return direction < 0 ? area.scrollTop > 1 : area.scrollTop + area.clientHeight < area.scrollHeight - 1;
}

function pageIndex(pages: HTMLElement) {
  return Math.min(chapters.length - 1, Math.max(0, Math.round(pages.scrollTop / pages.clientHeight)));
}

export function Landing() {
  const [active, setActive] = useState(0);
  const shell = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = shell.current;
    const pages = viewport.current;
    if (!root || !pages) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let wheelAt = -Infinity;
    let wheelDelta = 0;
    let wheelUsed = false;
    let wheelDestination: number | null = null;
    let swipe: { x: number; y: number; index: number; mode?: "page" | "native" } | null = null;

    function goTo(index: number) {
      if (!pages || index < 0 || index >= chapters.length) return;
      pages.scrollTo({ top: index * pages.clientHeight, behavior: motion.matches ? "instant" : "smooth" });
    }

    function wheel(event: WheelEvent) {
      if (!pages || event.ctrlKey || event.metaKey || Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.deltaY === 0) return;
      if (event.target instanceof Element && event.target.closest("[data-guide-menu], .public-navigation.is-open")) return;
      const direction = Math.sign(event.deltaY);
      if (canScrollInside(event.target, direction)) return;
      event.preventDefault();

      const now = performance.now();
      if (now - wheelAt > 150) {
        wheelUsed = false;
        wheelDelta = 0;
      }
      wheelAt = now;
      if (wheelUsed) return;
      if (wheelDestination !== null && Math.abs(pages.scrollTop - wheelDestination * pages.clientHeight) > 3 &&
        Math.abs(pages.scrollTop / pages.clientHeight - pageIndex(pages)) > .01) return;
      const multiplier = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? pages.clientHeight : 1;
      wheelDelta = (Math.sign(wheelDelta) === direction ? wheelDelta : 0) + event.deltaY * multiplier;
      if (Math.abs(wheelDelta) < 24) return;

      wheelUsed = true;
      const next = pageIndex(pages) + direction;
      if (next < 0 || next >= chapters.length) return;
      wheelDestination = next;
      goTo(next);
    }

    function keydown(event: KeyboardEvent) {
      if (!pages || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target instanceof Element && event.target.closest("a, button, input, select, textarea, [contenteditable], [data-guide-menu]")) return;
      if (event.key === "Home" || event.key === "End") {
        event.preventDefault();
        goTo(event.key === "Home" ? 0 : chapters.length - 1);
        return;
      }
      const direction = ["PageDown", "ArrowDown"].includes(event.key) || (event.key === " " && !event.shiftKey) ? 1
        : ["PageUp", "ArrowUp"].includes(event.key) || (event.key === " " && event.shiftKey) ? -1 : 0;
      if (!direction || canScrollInside(event.target, direction)) return;
      event.preventDefault();
      if (!event.repeat) goTo(pageIndex(pages) + direction);
    }

    function touchstart(event: TouchEvent) {
      swipe = null;
      if (!pages || event.touches.length !== 1) return;
      const [{ clientX, clientY }] = event.touches;
      swipe = { x: clientX, y: clientY, index: pageIndex(pages) };
    }

    function touchmove(event: TouchEvent) {
      if (!swipe || event.touches.length !== 1) { swipe = null; return; }
      const [{ clientX, clientY }] = event.touches;
      const horizontal = swipe.x - clientX;
      const vertical = swipe.y - clientY;
      if (!swipe.mode && Math.max(Math.abs(horizontal), Math.abs(vertical)) >= 6) {
        swipe.mode = !event.cancelable || Math.abs(horizontal) >= Math.abs(vertical) || canScrollInside(event.target, Math.sign(vertical)) ? "native" : "page";
      }
      if (swipe.mode === "page") event.preventDefault();
    }

    function touchend(event: TouchEvent) {
      const end = event.changedTouches[0];
      if (swipe?.mode === "page" && end && Math.abs(swipe.y - end.clientY) >= 32) {
        goTo(swipe.index + Math.sign(swipe.y - end.clientY));
      }
      swipe = null;
    }

    function touchcancel() { swipe = null; }

    root.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keydown", keydown);
    pages.addEventListener("touchstart", touchstart, { passive: true });
    pages.addEventListener("touchmove", touchmove, { passive: false });
    pages.addEventListener("touchend", touchend, { passive: true });
    pages.addEventListener("touchcancel", touchcancel);
    return () => {
      root.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", keydown);
      pages.removeEventListener("touchstart", touchstart);
      pages.removeEventListener("touchmove", touchmove);
      pages.removeEventListener("touchend", touchend);
      pages.removeEventListener("touchcancel", touchcancel);
    };
  }, []);

  return <div className="landing" ref={shell}>
    <a className="skip" href="#intro">본문으로 이동</a>
    <PublicHeader current="/" />
    <nav className="chapter-nav" aria-label="소개 페이지 이동">
      {chapters.map(({ id, nav }, index) => <a key={id} href={`#${id}`} aria-label={nav} aria-current={active === index ? "location" : undefined} title={nav}><span /></a>)}
    </nav>
    <main className="landing-pages" ref={viewport} onScroll={(event) => setActive(pageIndex(event.currentTarget))}>
      {chapters.map((chapter, index) => {
        const Heading = index === 0 ? "h1" : "h2";
        return <section id={chapter.id} key={chapter.id} data-chapter={chapter.image} className="chapter" aria-labelledby={`title-${chapter.id}`}>
          <ChapterArtwork image={chapter.image} first={index === 0} />
          <div className="chapter-inner">
            <div className="chapter-copy">
              <span className="chapter-label"><chapter.icon size={16} aria-hidden />{chapter.label}</span>
              <Heading id={`title-${chapter.id}`}>{chapter.lines.map((line) => <span key={line}>{line}</span>)}</Heading>
              <p>{chapter.description}</p>
              <div className="chapter-actions">
                <Link className="button primary" href={chapter.href}>{chapter.cta}</Link>
                <Link className="button glass" href={chapter.moreHref}>{chapter.more}</Link>
              </div>
            </div>
          </div>
          {index < chapters.length - 1
            ? <a className="next-chapter" href={`#${chapters[index + 1].id}`}><ArrowDown size={17} aria-hidden />아래로 스크롤</a>
            : <a className="next-chapter to-top" href="#intro"><ArrowUp size={17} aria-hidden />맨 위로</a>}
          <SiteFooter compact />
        </section>;
      })}
    </main>
  </div>;
}
