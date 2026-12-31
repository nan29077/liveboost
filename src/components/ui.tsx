"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { requestJson } from "@/lib/request";
import { emptyWorkspace, seoulTime, type Workspace } from "@/lib/workspace";

export const fmt = (value: number) => new Intl.NumberFormat("ko-KR").format(value);
export const krw = (value: number) => `${fmt(value)}원`;
export const shortWon = (value: number) => {
  if (Math.abs(value) >= 100000000) return `${(value / 100000000).toFixed(1).replace(/\.0$/, "")}억`;
  if (Math.abs(value) >= 10000) return `${fmt(Math.round(value / 1000) / 10)}만`;
  return fmt(value);
};
export const dateTime = (iso: string) => seoulTime(iso, { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
export const fullDate = (iso: string) => seoulTime(iso, { year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "numeric" });
export const dayOnly = (iso: string) => seoulTime(iso, { year: "numeric", month: "numeric", day: "numeric" });

export type WorkspaceResult = Workspace & { result?: Record<string, unknown> | null };
export type Update = (input: Record<string, unknown>, options?: { quiet?: boolean; success?: string }) => Promise<WorkspaceResult | null>;

export function workspaceAction(input: Record<string, unknown>): Promise<WorkspaceResult> {
  return requestJson<WorkspaceResult>("/api/workspace", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

/** 데이터를 불러온 뒤에 생기는 영역(#history 등)으로 주소의 위치 표시를 따라 이동한다. */
export function useHashScroll(ready: boolean) {
  useEffect(() => {
    if (ready && window.location.hash.length > 1) document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: "start" });
  }, [ready]);
}

/** 서버의 작업공간 데이터를 불러오고, 작업(action)을 보내는 공용 훅 */
export function useWorkspace() {
  const [workspace, setWorkspace] = useState<Workspace>(emptyWorkspace);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const runningUpdate = useRef(false);

  const reload = useCallback(async () => {
    try {
      setWorkspace(await requestJson<Workspace>("/api/workspace", { cache: "no-store" }, "정보를 불러올 수 없어요."));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "정보를 불러올 수 없어요.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  const update: Update = async (input, options = {}) => {
    if (runningUpdate.current) return null;
    runningUpdate.current = true;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const next = await workspaceAction(input);
      setWorkspace(next);
      if (!options.quiet) setNotice(options.success ?? "변경 사항을 저장했어요.");
      return next;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "잠시 후 다시 시도해 주세요.");
      return null;
    } finally {
      runningUpdate.current = false;
      setBusy(false);
    }
  };

  return { workspace, loading, busy, error, notice, update, reload, setError };
}

export function Heading({ title, description, children }: { title: string; description?: string; children?: React.ReactNode }) {
  return <div className="page-heading"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{children && <div className="heading-actions">{children}</div>}</div>;
}

export function Stat({ icon: Icon, label, value, hint, tone = "blue" }: { icon: LucideIcon; label: string; value: string; hint?: string; tone?: string }) {
  return <div className="card stat">
    <span className={`offer-icon ${tone}`}><Icon size={20} aria-hidden /></span>
    <span className="stat-label">{label}</span>
    <strong>{value}</strong>
    {hint && <small>{hint}</small>}
  </div>;
}

export function Empty({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: React.ReactNode }) {
  return <div className="card empty-card"><Icon size={28} aria-hidden /><h2>{title}</h2>{children}</div>;
}

/** 간단한 막대 차트 (외부 라이브러리 없이 CSS로 그림) */
export function Bars({ data, series, label }: { data: { label: string; values: number[] }[]; series: { name: string; tone: string }[]; label: string }) {
  const max = Math.max(1, ...data.flatMap(({ values }) => values));
  return <figure className="bars" aria-label={label}>
    <div className="bars-legend">{series.map(({ name, tone }) => <span key={name}><i className={`dot ${tone}`} />{name}</span>)}</div>
    <div className="bars-plot">
      {data.map((item, position) => <div className="bars-col" key={position} title={`${item.label} · ${item.values.map((value, index) => `${series[index].name} ${krw(value)}`).join(" · ")}`}>
        <div className="bars-stack">{item.values.map((value, index) =>
          <span key={index} className={`bar ${series[index].tone}`} style={{ height: `${Math.max(value ? 3 : 0, value / max * 100)}%` }} />)}</div>
        <span className="bars-x">{item.label}</span>
      </div>)}
    </div>
  </figure>;
}

export function Notices({ error, notice }: { error: string; notice: string }) {
  return <>
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="toast" role="status">{notice}</p>}
  </>;
}
