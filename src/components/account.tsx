"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Check, LockKeyhole, Radio } from "lucide-react";
import { platforms } from "@/lib/catalog";
import type { Workspace } from "@/lib/workspace";
import { Brand } from "./brand";

export async function workspaceAction(input: Record<string, unknown>): Promise<Workspace> {
  const response = await fetch("/api/workspace", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "잠시 후 다시 시도해 주세요.");
  return result as Workspace;
}

export function AccountForm({ signup, next }: { signup: boolean; next: string }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  async function deliver(input: Record<string, unknown>, destination = next) {
    setError("");
    setBusy(true);
    try {
      await workspaceAction(input);
      router.push(destination);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "잠시 후 다시 시도해 주세요.");
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (signup && selected.length === 0) {
      setError("방송 플랫폼을 하나 이상 선택해 주세요.");
      document.querySelector<HTMLInputElement>(".platform-options input")?.focus();
      return;
    }
    void deliver({ ...values, action: signup ? "signUp" : "signIn", platforms: selected, otherPlatform: values.otherPlatform ?? "" });
  }

  return <div className="auth-layout">
    <aside className="auth-visual">
      <Image src="/visuals/join.webp" alt="" fill sizes="(max-width: 850px) 0px, 45vw" />
      <Brand />
      <div className="auth-visual-copy"><Radio size={26} aria-hidden /><h2>다음 라이브를<br />함께 준비해요.</h2><p>평소 쓰는 방송 플랫폼으로 시작하세요.</p></div>
    </aside>
    <main className="auth-content">
      <div className="auth-mobile-brand"><Brand /></div>
      <div className="auth-form-wrap">
        <h1>{signup ? "라이브셀러 가입" : "셀러 로그인"}</h1>
        <p className="subtle">{signup ? "계정을 만들고 현재 방송 중인 플랫폼을 등록하세요." : "가입한 이메일과 비밀번호로 셀러 센터를 이용하세요."}</p>
        <form onSubmit={submit} className="stack">
          {signup && <label>셀러 이름<input name="name" placeholder="상점 또는 방송 이름" autoComplete="organization" maxLength={80} required /></label>}
          <div className={signup ? "field-pair" : "stack"}>
            <label>이메일<input type="email" name="email" autoComplete="username" placeholder="seller@example.com" maxLength={254} required /></label>
            <label>비밀번호<input type="password" name="password" autoComplete={signup ? "new-password" : "current-password"} placeholder={signup ? "10자 이상" : "비밀번호 입력"} minLength={10} maxLength={128} required /></label>
          </div>
          {signup && <fieldset className="platform-field">
            <legend>방송 플랫폼</legend>
            <p className="subtle">사용하는 플랫폼을 모두 선택하세요.</p>
            <div className="platform-options">{platforms.map((platform) =>
              <label className={selected.includes(platform) ? "checked" : ""} key={platform}>
                <input type="checkbox" checked={selected.includes(platform)} onChange={({ target }) =>
                  setSelected((previous) => target.checked ? [...previous, platform] : previous.filter((item) => item !== platform))} />
                <span className="checkmark"><Check size={12} aria-hidden /></span>{platform}
              </label>
            )}</div>
            {selected.includes("기타") && <label className="other-field">기타 플랫폼 이름<input name="otherPlatform" placeholder="방송 플랫폼을 직접 입력하세요" maxLength={100} required /></label>}
          </fieldset>}
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="button primary full" disabled={busy}>{busy ? "처리 중…" : signup ? "라이브셀러로 가입하기" : "로그인"}</button>
        </form>
        <p className="auth-switch">{signup ? "이미 계정이 있나요?" : "아직 계정이 없나요?"}{" "}<Link href={`${signup ? "/login" : "/signup"}?next=${encodeURIComponent(next)}`}>{signup ? "로그인" : "셀러 가입"}</Link></p>
        {!signup && <section className="auth-demo"><LockKeyhole size={18} aria-hidden /><div><strong>로컬 체험</strong><p>체험 셀러의 신청과 검수 과정을 확인할 수 있어요.</p><div className="button-row">
          <button className="button soft compact" onClick={() => void deliver({ action: "demo", role: "seller" })} disabled={busy}>체험 셀러</button>
          <button className="button soft compact" onClick={() => void deliver({ action: "demo", role: "operator" }, "/operations")} disabled={busy}>체험 운영자</button>
        </div></div></section>}
      </div>
    </main>
  </div>;
}
