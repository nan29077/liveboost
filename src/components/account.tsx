"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Building2, Check, FlaskConical, Radio, ShieldCheck, Store } from "lucide-react";
import { platforms } from "@/lib/catalog";
import { accountDestination } from "@/lib/workspace";
import { workspaceAction } from "./ui";
import { Brand } from "./brand";


export function AccountForm({ signup, next, testTools, agencySignup = false, previewOnly = false, authFailed = false, testToolsBlockedHost = null, invite }: {
  signup: boolean; next: string; testTools: boolean; testToolsBlockedHost?: string | null; agencySignup?: boolean; previewOnly?: boolean; authFailed?: boolean; invite?: { key: string; code: string; name: string };
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(authFailed ? "처리하지 못했어요. 계정 정보와 가입 항목을 확인하고 다시 시도해 주세요." : "");
  const router = useRouter();
  const adminLogin = !signup && next.startsWith("/admin");

  async function deliver(input: Record<string, unknown>) {
    setError("");
    setBusy(true);
    try {
      const result = await workspaceAction(input);
      const role = result.user?.role;
      router.push(accountDestination(role ?? "seller", next));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "잠시 후 다시 시도해 주세요.");
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (signup && !agencySignup && selected.length === 0) {
      setError("방송 플랫폼을 하나 이상 선택해 주세요.");
      document.querySelector<HTMLInputElement>(".platform-options input")?.focus();
      return;
    }
    void deliver({
      ...values, action: signup ? agencySignup ? "signUpAgency" : "signUp" : "signIn",
      platforms: selected, otherPlatform: values.otherPlatform ?? "", ...(invite ? { inviteKey: invite.key } : {}),
    });
  }

  return <div className="auth-layout">
    <aside className="auth-visual">
      <Image src="/visuals/pastel/join.webp" alt="" fill sizes="(max-width: 850px) 0px, 45vw" />
      <Brand />
      <div className="auth-visual-copy"><Radio size={26} aria-hidden />
        <h2>{adminLogin ? <>셀러의 광고 집행을<br />지원하세요.</> : agencySignup || invite ? <>라이브 광고를<br />함께 준비해요.</> : <>내 방송에 맞는<br />광고를 시작하세요.</>}</h2>
        <p>{adminLogin ? "셀러의 광고 신청과 집행 현황을 관리하세요." : agencySignup || invite ? "소속 셀러의 방송 일정에 맞춰 광고를 준비하세요." : "지금 쓰는 방송 채널로 광고를 신청하고 성과를 확인하세요."}</p>
      </div>
    </aside>
    <main className="auth-content">
      <div className="auth-mobile-brand"><Brand /></div>
      <div className="auth-form-wrap">
        <h1>{signup ? agencySignup ? "에이전시 가입" : "라이브셀러 가입" : adminLogin ? "최고관리자 로그인" : "라이브부스트 로그인"}</h1>
        <p className="subtle">{previewOnly ? "공개 미리보기에서는 아래 테스트 계정으로 로그인하세요." : invite ? `${invite.name} 소속 셀러로 가입해 방송 광고를 함께 준비하세요.` : signup ? agencySignup ? "소속 셀러를 등록해 방송 홍보 광고를 대신 신청하고 집행하세요." : "방송 중인 플랫폼을 등록하고, 방송 일정과 판매 목표에 맞는 광고를 신청하세요." : adminLogin ? "운영 계정의 이메일과 비밀번호를 입력해 주세요." : "이메일과 비밀번호를 입력하고 방송 광고를 관리하세요."}</p>
        {!previewOnly && <form action="/api/workspace" method="post" onSubmit={submit} className="stack">
          <input type="hidden" name="action" value={signup ? agencySignup ? "signUpAgency" : "signUp" : "signIn"} />
          <input type="hidden" name="next" value={next} />
          {invite && <input type="hidden" name="inviteKey" value={invite.key} />}
          {signup && <label>{agencySignup ? "에이전시 이름" : "셀러 이름"}<input name="name" autoComplete="organization" maxLength={80} required /></label>}
          <div className={signup ? "field-pair" : "stack"}>
            <label>이메일<input type="email" name="email" autoComplete="username" placeholder="seller@example.com" maxLength={254} required /></label>
            <label>비밀번호<input type="password" name="password" autoComplete={signup ? "new-password" : "current-password"} placeholder={signup ? "10자 이상" : "비밀번호 입력"} minLength={10} maxLength={128} required /></label>
          </div>
          {signup && !agencySignup && <>
            <PlatformOptions selected={selected} onChange={setSelected} />
            {invite ? <label>에이전시 코드<input value={invite.code} readOnly aria-describedby="invite-confirmation" /><small id="invite-confirmation">{invite.name}의 초대 링크에 지정된 코드예요.</small></label>
              : <label>에이전시 코드 <small>선택</small><input name="agencyCode" maxLength={32} autoCapitalize="characters" autoComplete="off" /></label>}
          </>}
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="button primary full" disabled={busy}>{busy ? "처리 중…" : signup ? agencySignup ? "에이전시로 가입하기" : "라이브셀러로 가입하기" : "로그인"}</button>
        </form>}
        {previewOnly && error && <p className="form-error" role="alert">{error}</p>}
        {!previewOnly && !adminLogin && <p className="auth-switch">{signup ? "이미 계정이 있나요?" : "아직 계정이 없나요?"}{" "}<Link href={`${signup ? "/login" : "/signup"}${next ? `?next=${encodeURIComponent(next)}` : ""}`}>{signup ? "로그인" : "셀러 가입"}</Link></p>}
        {!previewOnly && !adminLogin && !agencySignup && !invite && <p className="auth-switch">셀러를 관리하시나요? <Link href="/agency-signup">에이전시 가입</Link></p>}
        {!signup && testTools && <section className="auth-demo" aria-labelledby="demo-title">
          <div className="auth-demo-head"><FlaskConical size={18} aria-hidden /><strong id="demo-title">테스트 계정으로 바로 로그인</strong></div>
          <p>{previewOnly ? "이 주소에서 작성한 정보는 공개 테스트 계정 간에 공유돼요." : "비밀번호 없이 화면과 기능을 확인할 수 있는 개발용 계정이에요."}</p>
          <form className="demo-grid" action="/api/workspace" method="post">
            <input type="hidden" name="action" value="demo" />
            <input type="hidden" name="next" value={next} />
            <button type="submit" name="role" value="admin" className="demo-button admin" disabled={busy}>
              <ShieldCheck size={24} aria-hidden /><span><b>최고관리자</b><small>검수·결제·셀러 관리</small></span></button>
            <button type="submit" name="role" value="agency" className="demo-button agency" disabled={busy}>
              <Building2 size={24} aria-hidden /><span><b>에이전시</b><small>소속 셀러·대리 집행</small></span></button>
            <button type="submit" name="role" value="seller" className="demo-button seller" disabled={busy}>
              <Store size={24} aria-hidden /><span><b>라이브셀러</b><small>충전·광고 신청·성과</small></span></button>
          </form>
        </section>}
        {!signup && !testTools && testToolsBlockedHost && <section className="auth-demo" aria-labelledby="demo-blocked-title">
          <div className="auth-demo-head"><FlaskConical size={18} aria-hidden /><strong id="demo-blocked-title">이 주소에서는 테스트 계정 로그인이 꺼져 있어요</strong></div>
          <p>지금 접속한 주소({testToolsBlockedHost})가 등록된 미리보기 주소와 달라요. 내 PC에서는 http://127.0.0.1:3095 로 접속하거나,
            터널 주소가 바뀌었다면 <code>.env.local</code>의 <code>LIVEBOOST_PREVIEW_URL</code>을 지금 주소로 바꾼 뒤 개발 서버를 다시 켜 주세요.</p>
        </section>}
      </div>
    </main>
  </div>;
}

export function PlatformOptions({ selected, onChange, otherPlatform }: { selected: string[]; onChange: (values: string[]) => void; otherPlatform?: string }) {
  return <fieldset className="platform-field">
    <legend>방송 플랫폼</legend>
    <p className="subtle">사용하는 플랫폼을 모두 선택하세요.</p>
    <div className="platform-options">{platforms.map((platform) =>
      <label className={selected.includes(platform) ? "checked" : ""} key={platform}>
        <input type="checkbox" name="platforms" value={platform} checked={selected.includes(platform)} onChange={({ target }) =>
          onChange(target.checked ? [...selected, platform] : selected.filter((item) => item !== platform))} />
        <span className="checkmark"><Check size={12} aria-hidden /></span>{platform}
      </label>
    )}</div>
    {!selected.includes("기타") && <noscript><label>기타 선택 시 플랫폼 이름<input name="otherPlatform" maxLength={100} /></label></noscript>}
    {selected.includes("기타") && <label className="other-field">기타 플랫폼 이름<input name="otherPlatform" defaultValue={otherPlatform} maxLength={100} required /></label>}
  </fieldset>;
}
