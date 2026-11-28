"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowDown, BarChart3, CalendarDays, Layers3, Radio } from "lucide-react";
import { Brand } from "./brand";

const chapters = [
  {
    id: "intro", nav: "소개", image: "hero", icon: Radio, label: "라이브커머스 전문 광고",
    lines: ["당신의 방송을,", "더 많은 고객에게."],
    description: "라이브 방송을 알리고, 관심 있는 시청자를 쇼핑 고객으로 연결하세요. 방송 일정에 맞는 광고를 라이브부스트에서 고를 수 있어요.",
    cta: "라이브셀러로 가입하기", href: "/signup", more: "서비스 둘러보기", moreHref: "#channels",
  },
  {
    id: "channels", nav: "지원 플랫폼", image: "channels", icon: Radio, label: "지원 플랫폼",
    lines: ["지금 방송하는 곳에서", "그대로 시작하세요."],
    description: "그립, 클릭메이트, 네이버 쇼핑라이브, 유튜브부터 틱톡, 페이스북, 인스타그램까지. 여러 플랫폼을 운영 중이라면 가입할 때 함께 등록할 수 있어요.",
    cta: "내 방송 플랫폼으로 가입", href: "/signup", more: "광고 상품 살펴보기", moreHref: "#products",
  },
  {
    id: "products", nav: "광고 상품", image: "products", icon: Layers3, label: "방송에 맞는 광고",
    lines: ["첫 방송에는 가볍게,", "정기 방송에는 꾸준히."],
    description: "필요한 개별 광고를 고르거나, 사전 홍보와 방송 당일 유입을 패키지로 묶어보세요. 자주 방송한다면 월정액 슬롯으로 일정을 관리할 수 있어요.",
    cta: "광고 상품 비교하기", href: "/catalog", more: "월정액 슬롯 보기", moreHref: "/membership",
  },
  {
    id: "results", nav: "성과 확인", image: "performance", icon: BarChart3, label: "광고 효율과 성과",
    lines: ["다음 방송의 선택이", "더 쉬워지도록."],
    description: "예산과 객단가로 예상 구매 수와 손익을 먼저 계산해 보세요. 광고를 신청한 뒤에는 클릭, 상품 방문, 구매 성과를 각각 확인할 수 있어요.",
    cta: "광고 효과 계산하기", href: "/calculator", more: "라이브셀러로 가입하기", moreHref: "/signup",
  },
  {
    id: "start", nav: "시작하기", image: "join", icon: CalendarDays, label: "셀러 시작 안내",
    lines: ["다음 라이브를", "함께 준비해요."],
    description: "셀러 계정을 만들고 방송하는 플랫폼을 등록하세요. 방송 주소와 시간을 입력하면 필요한 광고를 신청할 수 있어요.",
    cta: "라이브셀러로 가입하기", href: "/signup", more: "셀러 센터 둘러보기", moreHref: "/dashboard",
  },
];

export function Landing() {
  const [active, setActive] = useState(0);

  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) setActive(chapters.findIndex(({ id }) => id === entry.target.id));
      }
    }, { rootMargin: "-45% 0px -45% 0px" });
    for (const { id } of chapters) {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    }
    return () => observer.disconnect();
  }, []);

  return <div className="landing">
    <a className="skip" href="#intro">본문으로 이동</a>
    <header className="landing-header">
      <Brand />
      <nav className="landing-menu" aria-label="서비스 메뉴">
        <a href="#channels">지원 플랫폼</a><a href="#products">광고 상품</a><a href="#results">성과 확인</a>
      </nav>
      <div className="landing-account"><Link href="/login">로그인</Link><Link className="button primary compact" href="/signup">셀러 가입</Link></div>
    </header>
    <nav className="chapter-nav" aria-label="소개 페이지 이동">
      {chapters.map(({ id, nav }, index) => <a key={id} href={`#${id}`} aria-label={nav} aria-current={active === index ? "location" : undefined} title={nav}><span /></a>)}
    </nav>
    <main>
      {chapters.map((chapter, index) => {
        const Heading = index === 0 ? "h1" : "h2";
        return <section id={chapter.id} key={chapter.id} data-chapter={chapter.image} className="chapter" aria-labelledby={`title-${chapter.id}`}>
          <Image fill sizes="100vw" preload={index === 0} src={`/visuals/${chapter.image}.webp`} alt="" className="chapter-photo" />
          <div className="chapter-inner">
            <div className="chapter-copy">
              <span className="chapter-label"><chapter.icon size={16} aria-hidden />{chapter.label}</span>
              <Heading id={`title-${chapter.id}`}>{chapter.lines[0]}<br />{chapter.lines[1]}</Heading>
              <p>{chapter.description}</p>
              {chapter.id === "start" && <ol className="start-steps"><li>셀러 계정 만들기</li><li>방송 플랫폼 등록</li><li>광고 신청</li></ol>}
              <div className="chapter-actions">
                <Link className="button primary" href={chapter.href}>{chapter.cta}</Link>
                {chapter.moreHref.startsWith("#")
                  ? <a className="button glass" href={chapter.moreHref}>{chapter.more}</a>
                  : <Link className="button glass" href={chapter.moreHref}>{chapter.more}</Link>}
              </div>
            </div>
          </div>
          {index < chapters.length - 1
            ? <a className="next-chapter" href={`#${chapters[index + 1].id}`}><ArrowDown size={15} aria-hidden />다음 안내</a>
            : <footer className="landing-footer"><span>라이브부스트 · LIVE BOOST</span><a href="#intro">맨 위로</a></footer>}
        </section>;
      })}
    </main>
  </div>;
}
