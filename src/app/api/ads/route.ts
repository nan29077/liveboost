import { NextRequest } from "next/server";
import { AdsError, adRule, assetList, campaignAsset, deleteAsset, isAdId, isUuid, readDraft, saveAdRule, saveAsset, writeDraft } from "@/lib/ad-store";
import { campaignAdView, completeSettlementCost, reviseAdCampaign, settleAdCampaign, syncDelivery, updateDelivery } from "@/lib/ad-operations";
import { cookieName, json, siteRequest } from "@/lib/http";
import { db } from "@/lib/db";
import { sessionAccount, testToolsEnabled, type Account } from "@/lib/store";
import { usingPreviewData, withHostData } from "@/lib/preview";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const maxAssetBytes = 20 * 1024 ** 2;

function requireAccount(request: NextRequest) {
  if (!siteRequest(request)) throw new AdsError("라이브부스트 접속 주소를 확인해 주세요.", 403);
  const account = sessionAccount(request.cookies.get(cookieName)?.value);
  if (!account) throw new AdsError("로그인해 주세요.", 401);
  return account;
}

function requireApplicant(account: Account) {
  if (account.role === "admin" || account.agencyId) throw new AdsError("광고를 작성할 수 있는 계정으로 로그인해 주세요.", 403);
}

function failed(error: unknown) {
  if (error instanceof AdsError) return json({ error: error.message }, error.status);
  if (error instanceof SyntaxError) return json({ error: "요청 형식을 확인해 주세요." }, 400);
  console.error("Liveboost ads request failed:", error);
  return json({ error: "잠시 후 다시 시도해 주세요." }, 500);
}

export function GET(request: NextRequest) {
  return withHostData(request.headers.get("host"), () => readAds(request));
}

function readAds(request: NextRequest) {
  try {
    const account = requireAccount(request);
    const query = request.nextUrl.searchParams;
    const campaign = query.get("campaign");
    if (campaign) return json({ campaign: campaignAdView(campaign, account, testToolsEnabled()) });
    const assetId = query.get("asset");
    if (isUuid(assetId)) {
      const asset = campaignAsset(account, assetId);
      if (!asset) throw new AdsError("광고 소재를 찾을 수 없어요.", 404);
      const headers = new Headers({
        "Content-Type": asset.mime, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Accept-Ranges": "bytes",
      });
      const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
      if (range && (range[1] || range[2])) {
        const start = range[1] ? Number(range[1]) : Math.max(0, asset.length - Number(range[2]));
        const end = range[1] && range[2] ? Math.min(Number(range[2]), asset.length - 1) : asset.length - 1;
        if (start >= asset.length || start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${asset.length}` } });
        headers.set("Content-Range", `bytes ${start}-${end}/${asset.length}`);
        headers.set("Content-Length", String(end - start + 1));
        return new Response(Uint8Array.from(asset.content.subarray(start, end + 1)), { status: 206, headers });
      }
      headers.set("Content-Length", String(asset.length));
      return new Response(Uint8Array.from(asset.content), { headers });
    }
    const channelsFor = query.get("channelsFor");
    if (channelsFor) {
      if (account.role !== "agency") throw new AdsError("소속 셀러의 채널만 확인할 수 있어요.", 403);
      const channels = db().prepare(`SELECT ch.id,ch.name,ch.platform,ch.otherPlatform,ch.url
        FROM seller_channels ch JOIN sellers s ON s.id=ch.ownerId WHERE s.id=? AND s.agencyId=? AND s.suspendedAt IS NULL ORDER BY ch.updatedAt DESC`)
        .all(channelsFor, account.id);
      return json({ channels });
    }
    const offer = query.get("offer");
    if (!isAdId(offer)) throw new AdsError("광고 상품을 선택해 주세요.", 404);
    const { form, operations } = adRule(offer, testToolsEnabled() ? "mock" : "manual");
    if (account.role === "admin") return json({ form, operations });
    requireApplicant(account);
    return json({ form, minimum: operations.minimum, surchargeBps: operations.surchargeBps, draft: readDraft(account.id, offer), assets: assetList(account.id) });
  } catch (error) { return failed(error); }
}

async function boundedBody(request: NextRequest, limit: number) {
  if (Number(request.headers.get("content-length")) > limit) throw new AdsError("파일 또는 입력 용량이 너무 커요.", 413);
  const reader = request.body?.getReader();
  if (!reader) throw new AdsError("파일 또는 입력 내용을 등록해 주세요.");
  const parts: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > limit) {
      void reader.cancel().catch(() => {});
      throw new AdsError("파일 또는 입력 용량이 너무 커요.", 413);
    }
    parts.push(value);
  }
  return Buffer.concat(parts, length);
}

export async function POST(request: NextRequest) {
  return withHostData(request.headers.get("host"), () => updateAds(request));
}

async function updateAds(request: NextRequest) {
  try {
    const account = requireAccount(request);
    const type = request.headers.get("content-type");
    if (type === "application/octet-stream") {
      requireApplicant(account);
      return json({ asset: saveAsset(account.id, request.nextUrl.searchParams.get("filename") ?? "", await boundedBody(request, maxAssetBytes)) }, 201);
    }
    if (!type?.startsWith("application/json")) throw new AdsError("요청 형식을 확인해 주세요.", 415);
    const input = JSON.parse((await boundedBody(request, 40000)).toString("utf8"));
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new AdsError("요청 형식을 확인해 주세요.");
    if (account.role === "admin") {
      if (input.action === "saveRule" && isAdId(input.offer)) return json(saveAdRule(input.offer, input.version, input.form, input.operations));
      if (input.action === "updateDelivery") updateDelivery(input);
      else if (input.action === "syncDelivery") {
        if (usingPreviewData()) throw new AdsError("공개 미리보기에서는 외부 매체에 연결할 수 없어요.", 403);
        await syncDelivery(input);
      }
      else if (input.action === "completeSettlementCost") completeSettlementCost(input, account.name);
      else if (input.action === "settle") settleAdCampaign(input, account.name);
      else throw new AdsError("지원하지 않는 관리자 작업이에요.");
      return json({ campaign: campaignAdView(input.campaign, account, testToolsEnabled()) });
    }
    requireApplicant(account);
    if (input.action === "revise") {
      reviseAdCampaign(input, account);
      return json({ campaign: campaignAdView(input.campaign, account, testToolsEnabled()) });
    }
    if (input.action === "deleteAsset") {
      deleteAsset(account.id, input.asset);
      return json({ assets: assetList(account.id) });
    }
    if (["saveRule", "updateDelivery", "syncDelivery", "completeSettlementCost", "settle"].includes(input.action)) throw new AdsError("최고관리자 권한이 필요해요.", 403);
    if (input.action !== "saveDraft" || !isAdId(input.offer)) throw new AdsError("지원하지 않는 작성 작업이에요.");
    writeDraft(account.id, input.offer, input.draft);
    return json({ saved: true });
  } catch (error) { return failed(error); }
}
