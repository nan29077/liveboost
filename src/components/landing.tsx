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
    lines: ["내 라이브에,", "쇼핑할 고객을."],
    description: "다음 방송의 특가를 미리 알리고, 방송이 열리면 관심 고객을 판매 페이지로 연결하세요. 상품과 방송 일정에 맞는 광고를 고를 수 있어요.",
    cta: "라이브셀러로 시작하기", href: "/signup", more: "맞춤 광고 상품 보기", moreHref: "/products",
  },
  {
    id: "channels", nav: "방송 플랫폼", image: "channels", icon: Radio, label: "셀러의 방송 채널에 맞춘 광고",
    lines: ["방송은 내 채널에서,", "광고는 채널에 맞게."],
    description: "그립, 클릭메이트, 네이버 쇼핑라이브, 유튜브 등에서 방송하시나요? 방송 주소나 쇼핑 페이지를 광고에 연결해 고객이 바로 찾아올 수 있게 하세요.",
    cta: "방송 플랫폼 확인하기", href: "/guide/platforms", more: "내 채널로 셀러 가입", moreHref: "/signup",
  },
  {
    id: "products", nav: "광고 상품", image: "products", icon: Layers3, label: "방송 단계별 광고 상품",
    lines: ["예고부터 유입까지,", "방송에 맞는 광고."],
    description: "특가 예고, 방송 당일 유입, 방송 후 구매 유도. 이번 회차에 필요한 개별 광고나 패키지를 선택하고, 정기 방송은 월정액 슬롯으로 준비하세요.",
    cta: "광고 상품 비교하기", href: "/products", more: "월정액 슬롯 보기", moreHref: "/products/membership",
  },
  {
    id: "results", nav: "광고 성과", image: "performance", icon: BarChart3, label: "라이브셀러를 위한 예산·성과 관리",
    lines: ["광고 성과를 보고,", "다음 예산을 설계."],
    description: "집행 전에는 객단가와 예산으로 손익분기 전환율을 계산하세요. 집행 후에는 광고 클릭, 상품 방문, 구매를 비교해 다음 방송에 투자할 금액을 정하세요.",
    cta: "라이브 광고 효과 계산하기", href: "/calculator", more: "셀러 센터 둘러보기", moreHref: "/dashboard",
  },
  {
    id: "start", nav: "셀러 가입", image: "join", icon: CalendarDays, label: "라이브셀러의 첫 광고 신청",
    lines: ["다음 라이브에", "맞춤 광고를 더하세요."],
    description: "라이브셀러로 가입한 뒤 방송 주소와 시작 시간을 등록하세요. 상품을 미리 알릴지, 방송 당일 고객을 모을지에 따라 광고를 선택할 수 있어요.",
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
    let wheelDirection = 0;
    let wheelTarget: { index: number; at: number } | null = null;
    let swipe: { x: number; y: number; index: number; mode?: "page" | "native" } | null = null;

    function goTo(index: number) {
      if (!pages || index < 0 || index >= chapters.length) return;
      pages.scrollTo({ top: index * pages.clientHeight, behavior: motion.matches ? "instant" : "smooth" });
    }

    function wheel(event: WheelEvent) {
      if (!pages || !event.cancelable || event.ctrlKey || event.metaKey || Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.deltaY === 0) return;
      if (event.target instanceof Element && event.target.closest("[data-guide-menu], .public-header:has(.public-menu-switch[open]) .public-navigation")) return;
      const direction = Math.sign(event.deltaY);
      if (canScrollInside(event.target, direction)) return;
      event.preventDefault();

      const now = performance.now();
      const changedDirection = direction !== wheelDirection;
      const sameGesture = !changedDirection && now - wheelAt < 150;
      wheelAt = now;
      wheelDirection = direction;
      if (sameGesture) return;

      // An immediate reversal should return to the previous chapter even if the animation is still in motion.
      const from = changedDirection && wheelTarget && now - wheelTarget.at < 450 ? wheelTarget.index : pageIndex(pages);
      const next = from + direction;
      if (next < 0 || next >= chapters.length) return;
      wheelTarget = { index: next, at: now };
      goTo(next);
    }

    function syncActive() {
      if (!pages) return;
      if (wheelTarget && Math.abs(pages.scrollTop - wheelTarget.index * pages.clientHeight) <= 1) wheelTarget = null;
      setActive(pageIndex(pages));
    }

    function keydown(event: KeyboardEvent) {
      if (!pages || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target instanceof Element && event.target.closest("a, button, input, select, textarea, [contenteditable], [data-guide-menu], dialog[open]")) return;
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
    pages.addEventListener("scroll", syncActive, { passive: true });
    window.addEventListener("resize", syncActive);
    window.addEventListener("keydown", keydown);
    pages.addEventListener("touchstart", touchstart, { passive: true });
    pages.addEventListener("touchmove", touchmove, { passive: false });
    pages.addEventListener("touchend", touchend, { passive: true });
    pages.addEventListener("touchcancel", touchcancel);
    syncActive();
    return () => {
      root.removeEventListener("wheel", wheel);
      pages.removeEventListener("scroll", syncActive);
      window.removeEventListener("resize", syncActive);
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
    <main className="landing-pages" ref={viewport}>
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
