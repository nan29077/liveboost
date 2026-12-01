import type { AdMetrics } from "./ad-delivery";

export type ProviderReport = {
  metrics: AdMetrics; series: { date: string; metrics: AdMetrics }[]; reportedCost: number | null;
};
export type ReportAdapter = { report(reference: string, startsAt: string): Promise<ProviderReport> };

export class ReportError extends Error {
  constructor(public readonly reason: "configuration" | "reference" | "status" | "response" | "network", public readonly upstreamStatus?: number) {
    super(reason);
  }
}

const dateKst = (value: string) => new Date(Date.parse(value) + 9 * 3600000).toISOString().slice(0, 10);
const object = (value: unknown) => value && typeof value === "object" ? value as Record<string, unknown> : {};
const count = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;

function documentedMetrics(source: Record<string, unknown>, live: boolean): AdMetrics {
  const clicks = count(source[live ? "click_count" : "click"]);
  const impressions = count(source[live ? "impression_count" : "impression"]);
  const conversions = count(source.conversion);
  return {
    ...(clicks === undefined ? {} : { clicks }), ...(impressions === undefined ? {} : { impressions }),
    ...(conversions === undefined || live ? {} : { conversions }),
  };
}

// Buzzvil OpenAPI 1.1.0 documents these advertiser endpoints as read-only.
export const buzzvilReport: ReportAdapter = {
  async report(reference, startsAt) {
    const token = process.env.LIVEBOOST_BUZZVIL_AD_TOKEN;
    if (process.env.LIVEBOOST_BUZZVIL_REPORTS !== "true" || !token) throw new ReportError("configuration");
    const match = /^([1-9][0-9]{0,19})(?::([1-9][0-9]{0,19}))?$/.exec(reference);
    if (!match) throw new ReportError("reference");
    const [, groupId, campaignId] = match;
    const url = new URL(`https://ad.buzzvil.com/api/public/adgroups/${groupId}/${campaignId ? "livecommerce_report" : "report"}`);
    if (!campaignId) {
      const end = dateKst(new Date().toISOString());
      const start = dateKst(startsAt);
      if (start > end) throw new ReportError("reference");
      url.searchParams.set("start_date", start);
      url.searchParams.set("end_date", end);
    }
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { Accept: "application/json", Authorization: `Token ${token}` },
        signal: AbortSignal.timeout(8000), cache: "no-store", redirect: "error",
      });
    } catch { throw new ReportError("network"); }
    if (!response.ok) throw new ReportError("status", response.status);
    const body = object(await response.json().catch(() => { throw new ReportError("response"); }));
    if (campaignId) {
      if (!Array.isArray(body.campaigns)) throw new ReportError("response");
      const campaign = body.campaigns.find((row) => String(object(row).id) === campaignId);
      if (!campaign) throw new ReportError("reference");
      return { metrics: documentedMetrics(object(campaign), true), series: [], reportedCost: null };
    }
    const group = object(body.adgroup);
    if (!Array.isArray(body.reports) || String(group.id) !== groupId) throw new ReportError("response");
    const byDate = new Map<string, { metrics: AdMetrics; cost?: number }>();
    for (const row of body.reports) {
      const record = object(row);
      const date = record.date;
      if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || byDate.has(date)) throw new ReportError("response");
      byDate.set(date, { metrics: documentedMetrics(record, false), cost: typeof record.cost === "number" && Number.isFinite(record.cost) && record.cost >= 0 ? record.cost : undefined });
    }
    const days = [...byDate];
    const metrics: AdMetrics = {};
    for (const key of ["impressions", "clicks", "conversions"] as const) {
      if (days.length && days.every(([, day]) => day.metrics[key] !== undefined)) {
        const sum = days.reduce((total, [, day]) => total + day.metrics[key]!, 0);
        if (Number.isSafeInteger(sum)) metrics[key] = sum;
      }
    }
    const reportedCost = group.currency === "KRW" && days.length && days.every(([, day]) => day.cost !== undefined)
      ? days.reduce((total, [, day]) => total + day.cost!, 0) : null;
    return { metrics, reportedCost, series: days.map(([date, { metrics }]) => ({ date, metrics })).sort((a, b) => a.date.localeCompare(b.date)) };
  },
};
