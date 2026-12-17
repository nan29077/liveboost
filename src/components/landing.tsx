"use client";

import { getImageProps } from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, BarChart3, CalendarDays, Layers3, Radio } from "lucide-react";
import { PublicHeader } from "./public-header";
import { SiteFooter } from "./site-experience";

const chapters = [
  {
    id: "intro", nav: "서비스 소개", image: "hero", icon: Radio, label: "라이브커머스 광고",
    lines: ["내 라이브 방송을", "관심 고객에게."],
    description: "방송 전에는 특가를 알리고, 방송 중에는 고객을 모으세요.",
    cta: "라이브셀러로 시작하기", href: "/signup", more: "광고 상품 비교하기", moreHref: "/products",
  },
  {
    id: "channels", nav: "방송 플랫폼", image: "channels", icon: Radio, label: "방송 채널",
    lines: ["지금 쓰는 채널로", "방송을 홍보하세요."],
    description: "광고를 내 방송이나 상품 페이지로 연결하세요.",
    cta: "방송 플랫폼 확인하기", href: "/guide/platforms", more: "내 채널로 셀러 가입", moreHref: "/signup",
  },
  {
    id: "products", nav: "광고 상품", image: "products", icon: Layers3, label: "광고 상품",
    lines: ["방송 일정에 맞춰", "필요한 광고를."],
    description: "개별 광고, 패키지, 월정액 중에서 고르세요.",
    cta: "광고 상품 비교하기", href: "/products", more: "월정액 슬롯 보기", moreHref: "/products/membership",
  },
  {
    id: "results", nav: "광고 성과", image: "performance", icon: BarChart3, label: "광고 성과",
    lines: ["광고 성과를 보고", "다음 방송을 준비해요."],
    description: "예상 손익을 계산하고, 집행 후 클릭과 구매를 확인하세요.",
    cta: "라이브 광고 효과 계산하기", href: "/calculator", more: "셀러 센터 둘러보기", moreHref: "/dashboard",
  },
  {
    id: "start", nav: "셀러 가입", image: "join", icon: CalendarDays, label: "첫 광고 신청",
    lines: ["다가오는 라이브를", "광고로 알려 보세요."],
    description: "가입 후 방송 주소와 시작 시간을 등록하세요.",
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
        const [firstLine, secondLine] = chapter.lines;
        return <section id={chapter.id} key={chapter.id} data-chapter={chapter.image} className="chapter" aria-labelledby={`title-${chapter.id}`}>
          <ChapterArtwork image={chapter.image} first={index === 0} />
          <div className="chapter-inner">
            <div className="chapter-copy">
              <span className="chapter-label"><chapter.icon size={16} aria-hidden />{chapter.label}</span>
              <Heading id={`title-${chapter.id}`}><span>{firstLine}</span>{" "}<span>{secondLine}</span></Heading>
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
