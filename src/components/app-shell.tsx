"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { House, LogIn, LogOut, Menu, X, type LucideIcon } from "lucide-react";
import { Brand } from "./brand";
import { Avatar } from "./avatar";

export type NavItem = { href: string; name: string; icon: LucideIcon; badge?: number; mobile?: boolean; short?: string };
export type NavGroup = { title: string; items: NavItem[] };

type Props = {
  area: string;
  current: string;
  groups: NavGroup[];
  user: { name: string; email: string; roleLabel: string; demo: boolean; avatar?: number; profileHref?: string } | null;
  headerExtra?: React.ReactNode;
  onSignOut: () => void;
  busy: boolean;
  children: React.ReactNode;
};

export function AppShell({ area, current, groups, user, headerExtra, onSignOut, busy, children }: Props) {
  const [open, setOpen] = useState(false);
  const items = groups.flatMap(({ items }) => items);
  const tabs = items.filter(({ mobile }) => mobile).slice(0, 4);

  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", close);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", close); document.body.style.overflow = ""; };
  }, [open]);

  const sidebar = <>
    <div className="side-brand"><Brand /><span className="side-area">{area}</span></div>
    {user && <div className="side-user">
      {user.avatar ? <Avatar id={user.avatar} /> : <span className="avatar" aria-hidden>{user.name.slice(0, 1)}</span>}
      <div><strong>{user.name}</strong><span>{user.roleLabel}{user.demo ? " · 테스트" : ""}</span></div>
    </div>}
    <nav className="side-nav" aria-label={`${area} 메뉴`}>
      {groups.map((group) => <div className="side-group" key={group.title}>
        <span className="side-group-title">{group.title}</span>
        {group.items.map(({ href, name, icon: Icon, badge }) =>
          <Link href={href} key={href} aria-current={current === href ? "page" : undefined} onClick={() => setOpen(false)}>
            <Icon size={19} aria-hidden /><span>{name}</span>{badge ? <em className="side-badge">{badge}</em> : null}
          </Link>)}
      </div>)}
    </nav>
    <div className="side-footer">
      <Link href="/" className="side-action"><House size={18} aria-hidden />메인으로</Link>
      {user
        ? <button type="button" className="side-action danger" disabled={busy} onClick={() => { setOpen(false); onSignOut(); }}><LogOut size={18} aria-hidden />로그아웃</button>
        : <Link href="/login" className="side-action"><LogIn size={18} aria-hidden />로그인</Link>}
    </div>
  </>;

  const profile = user?.avatar && user.profileHref ? <Link className="shell-profile" href={user.profileHref} aria-label="내 프로필"><Avatar id={user.avatar} size={34} /></Link> : null;

  return <div className={`app-shell${tabs.length ? " has-tabs" : ""}`}>
    <a className="skip" href="#main-content">본문으로 이동</a>
    <aside className="app-sidebar">{sidebar}</aside>

    <header className="mobile-bar">
      <button type="button" className="icon-button" aria-label="메뉴 열기" aria-expanded={open} onClick={() => setOpen(true)}><Menu size={22} /></button>
      <Brand />
      <div className="mobile-bar-extra">{headerExtra}{profile}</div>
    </header>
    {open && <div className="drawer-backdrop" onClick={() => setOpen(false)} aria-hidden />}
    <aside className={`app-drawer${open ? " open" : ""}`} aria-hidden={!open} inert={!open}>
      <button type="button" className="icon-button drawer-close" aria-label="메뉴 닫기" onClick={() => setOpen(false)}><X size={22} /></button>
      {sidebar}
    </aside>

    <div className="app-body">
      {(headerExtra || profile) && <div className="desktop-bar">{headerExtra}{profile}</div>}
      <main className="app-main" id="main-content">{children}</main>
    </div>

    {tabs.length > 0 && <nav className="tab-bar" aria-label="빠른 메뉴">
      {tabs.map(({ href, name, short, icon: Icon, badge }) => <Link key={href} href={href} aria-current={current === href ? "page" : undefined}>
        <span className="tab-icon"><Icon size={21} aria-hidden />{badge ? <em>{badge}</em> : null}</span>{short ?? name}
      </Link>)}
      <button type="button" onClick={() => setOpen(true)}><span className="tab-icon"><Menu size={21} aria-hidden /></span>메뉴</button>
    </nav>}
  </div>;
}
