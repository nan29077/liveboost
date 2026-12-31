import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHmac, randomUUID, scryptSync } from "node:crypto";
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import net from "node:net";
import { basename, dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";

const adminEmail = "admin-verification@example.test";
const adminPassword = randomUUID();
const salt = randomUUID().replaceAll("-", "");
const adminPasswordHash = `${salt}:${scryptSync(adminPassword, salt, 64).toString("hex")}`;
const webhookSecret = randomUUID();
const sellerPassword = randomUUID();
const newPassword = randomUUID();
const sellerEmail = "seller-verification@example.test";
const workspace = "/api/workspace";
const ads = "/api/ads";
const configuredPreviewHost = "preview-verification.example.test";
const service = "/api/service";
const mock = "/api/mock-pg";
const webhook = "/api/payments/webhook";

function requestWithHost(base, host, origin, input, pathname = workspace) {
  return new Promise((resolve, reject) => {
    const outgoing = httpRequest(new URL(pathname, base), {
      method: "POST", headers: { Host: host, Origin: origin, "Content-Type": "application/json" },
    }, (response) => {
      let body = "";
      response.setEncoding("utf8").on("data", (chunk) => { body += chunk; });
      response.on("end", () => {
        try { resolve({ status: response.statusCode, headers: response.headers, body: JSON.parse(body) }); }
        catch (error) { reject(error); }
      });
      response.on("error", reject);
    });
    outgoing.on("error", reject);
    outgoing.end(JSON.stringify(input));
  });
}

async function freePort() {
  const listener = net.createServer();
  await new Promise((resolve, reject) => listener.once("error", reject).listen(0, "127.0.0.1", resolve));
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function startApp(dataDir, testTools, confirmedFixture = false) {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const fixtureArgs = confirmedFixture ? ["--require", resolve("scripts/fixtures/buzzvil-report.cjs")] : [];
  const server = spawn(process.execPath, [...fixtureArgs, "node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], {
    env: {
      ...process.env, LIVEBOOST_DATA_DIR: dataDir, LIVEBOOST_TEST_TOOLS: String(testTools),
      LIVEBOOST_ADMIN_EMAIL: adminEmail, LIVEBOOST_ADMIN_PASSWORD_HASH: adminPasswordHash, MOCK_PG_WEBHOOK_SECRET: webhookSecret, PAYMENT_PROVIDER: "mock",
      LIVEBOOST_SITE_URL: "https://liveboost-verification.example.test",
      LIVEBOOST_PREVIEW_URL: `https://${configuredPreviewHost}`, LIVEBOOST_PREVIEW_DEMO: "true",
      LIVEBOOST_AD_BILLING_CONFIRMED: String(confirmedFixture), LIVEBOOST_BUZZVIL_REPORTS: String(confirmedFixture),
      LIVEBOOST_BUZZVIL_AD_TOKEN: confirmedFixture ? "local-test-only" : "",
    },
    windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  });
  const stopped = new Promise((resolve) => {
    server.once("exit", resolve);
    server.once("error", resolve);
  });
  let output = "";
  for (const stream of [server.stdout, server.stderr]) stream.on("data", (chunk) => { output += chunk; });
  async function stop() {
    if (server.exitCode === null) server.kill();
    await stopped;
  }
  for (let attempt = 0; attempt < 480; attempt++) {
    if (server.exitCode !== null) break;
    try {
      if ((await fetch(base + workspace)).ok) return { base, stop, logs: () => output };
    } catch {}
    await delay(125);
  }
  await stop();
  throw new Error(`검증 서버를 시작하지 못했어요. npm run build를 먼저 실행하세요.\n${output}`);
}

function client(base) {
  let cookie = "";
  async function request(pathname, input, expected = 200, headers = {}) {
    const response = await fetch(base + pathname, {
      method: input === undefined ? "GET" : "POST",
      headers: { ...(input === undefined ? {} : { "Content-Type": "application/json" }), ...(cookie ? { cookie } : {}), ...headers },
      body: input === undefined ? undefined : typeof input === "string" ? input : JSON.stringify(input),
    });
    const data = response.headers.get("content-type")?.includes("application/json") ? await response.json() : await response.text();
    const description = typeof input === "object" ? input.action : "";
    assert.equal(response.status, expected, `${pathname} ${description ?? ""} · ${data.error ?? ""}`);
    const session = response.headers.getSetCookie()[0];
    if (session) cookie = session.split(";")[0];
    return data;
  }
  function media(pathname, init = {}) {
    return fetch(base + pathname, { ...init, headers: { ...(cookie ? { cookie } : {}), ...init.headers } });
  }
  return { request, media, session: () => cookie.slice(cookie.indexOf("=") + 1), workspace: (input, expected) => request(workspace, input, expected), service: (input, expected) => request(service, input, expected) };
}

const at = (days = 1) => new Date(Date.now() + days * 86400000 + 9 * 3600000).toISOString().slice(0, 16);
const draft = () => ({
  action: "createCampaign", requestKey: randomUUID(), title: "방송 검증", platform: "그립 (Grip)",
  channelUrl: "https://example.test/live", creativeUrl: "https://example.test/creative", startsAt: at(), notes: "검증용 소재",
  application: { version: 1, answers: { product: "검증 상품", question: "상품 이름은?", answer: "검증 상품" } },
});
const auth = (email, password) => ({ action: "signIn", email, password });

async function charge(seller, method, amount) {
  const created = await seller.workspace({ action: "createCharge", amount, method });
  const token = new URL(created.result.checkout.url, "http://localhost").searchParams.get("token");
  const decision = await seller.request(mock, { token, decision: "approve" });
  const result = new URL(decision.redirect, "http://localhost").searchParams;
  const input = {
    action: "confirmCharge", paymentKey: result.get("paymentKey"), orderId: result.get("orderId"), amount: Number(result.get("amount")),
  };
  const approved = await seller.workspace(input);
  return { input, payment: approved.payments.find(({ orderId }) => orderId === input.orderId) };
}

async function verify(app, dataDir) {
  const seller = client(app.base);
  const other = client(app.base);
  const secondSession = client(app.base);
  const admin = client(app.base);
  const guest = client(app.base);
  const signup = { action: "signUp", name: "검증 셀러", email: sellerEmail, password: sellerPassword, platforms: ["그립 (Grip)", "기타"], otherPlatform: "테스트 방송" };

  await seller.workspace(signup, 201);
  await guest.workspace(signup, 409);
  await other.workspace({ ...signup, email: "other@example.test", name: "다른 셀러" }, 201);
  await secondSession.workspace(auth(sellerEmail, sellerPassword));
  await seller.workspace({ action: "updateProfile", name: "수정한 검증 셀러", platforms: ["유튜브 (YouTube)", "기타"], otherPlatform: "직접 등록" });
  assert.equal((await seller.workspace()).user.otherPlatform, "직접 등록");
  await seller.workspace({ action: "changePassword", currentPassword: sellerPassword, newPassword, confirmPassword: "일치하지 않는 비밀번호" }, 400);
  await seller.workspace({ action: "changePassword", currentPassword: sellerPassword, newPassword, confirmPassword: newPassword });
  assert.equal((await secondSession.workspace()).user, null);
  await secondSession.workspace(auth(sellerEmail, sellerPassword), 401);
  await secondSession.workspace(auth(sellerEmail, newPassword));
  // 같은 이메일로 5번 틀리면 올바른 비밀번호도 잠시 막힌다.
  const attacker = client(app.base);
  for (let attempt = 0; attempt < 5; attempt += 1) await attacker.workspace(auth("other@example.test", "틀린 비밀번호 입력값"), 401);
  await attacker.workspace(auth("other@example.test", sellerPassword), 429);
  await attacker.workspace(auth("other-unknown@example.test", sellerPassword), 401);
  // 한꺼번에 보낸 시도도 5번까지만 비밀번호를 확인한다.
  const burst = await Promise.all(Array.from({ length: 12 }, () => fetch(app.base + workspace, {
    method: "POST", headers: { "Content-Type": "application/json", origin: app.base }, body: JSON.stringify(auth("burst@example.test", "틀린 비밀번호 입력값")),
  }).then(({ status }) => status)));
  assert.deepEqual([burst.filter((status) => status === 401).length, burst.filter((status) => status === 429).length], [5, 7]);
  const adminHome = await admin.workspace(auth(adminEmail, adminPassword));
  assert.equal(adminHome.user.role, "admin");
  assert.equal(adminHome.user.demo, false);
  const sellerId = adminHome.admin.sellers.find(({ email }) => email === sellerEmail).id;
  const otherId = adminHome.admin.sellers.find(({ email }) => email === "other@example.test").id;
  await seller.workspace({ action: "setSellerAccess", sellerId: otherId }, 403);
  await guest.workspace({ action: "saveChannel" }, 401);

  const savedChannel = { action: "saveChannel", name: "정기 방송", platform: "기타", otherPlatform: "자체 라이브", url: "https://example.test/channel" };
  const channel = (await seller.workspace(savedChannel)).channels[0];
  assert.equal((await secondSession.workspace()).channels[0].id, channel.id);
  await other.workspace({ ...savedChannel, id: channel.id }, 404);
  await other.workspace({ action: "removeChannel", id: channel.id }, 404);
  await seller.workspace({ ...savedChannel, id: channel.id, url: "http://example.test/no-https" }, 400);
  assert.equal((await seller.workspace({ ...savedChannel, id: channel.id, name: "채널 이름 변경" })).channels[0].name, "채널 이름 변경");

  await seller.workspace({ ...draft(), offerId: "live", expectedPrice: 15000 }, 409);
  const card = await charge(seller, "card", 300000);
  assert.equal(card.payment.status, "paid");
  assert.equal((await seller.workspace(card.input)).wallet.balance, 300000);
  const virtual = await charge(seller, "virtual_account", 20000);
  assert.equal(virtual.payment.status, "waiting_deposit");
  assert.equal((await seller.request(mock, { action: "deposit", paymentKey: virtual.input.paymentKey })).ok, true);
  const deposit = JSON.stringify({ type: "deposit_confirmed", paymentKey: virtual.input.paymentKey, orderId: virtual.input.orderId, amount: 20000 });
  await seller.request(webhook, deposit, 401);
  const signature = createHmac("sha256", webhookSecret).update(deposit).digest("hex");
  assert.equal((await seller.request(webhook, deposit, 200, { "x-mockpg-signature": signature })).duplicate, true);
  assert.equal((await seller.workspace()).wallet.balance, 320000);
  console.log("계정, 권한, 채널, 카드 충전과 가상계좌 중복 입금 검증 통과");

  const application = { ...draft(), offerId: "live", expectedPrice: 15000 };
  const created = await seller.workspace(application);
  const campaign = created.campaigns[0];
  assert.equal(created.wallet.held, 15000);
  assert.equal((await seller.workspace(application)).campaigns.length, 1);
  const edit = { ...application, action: "updateCampaign", id: campaign.id, expectedRevision: campaign.history[0].id, title: "수정한 방송", startsAt: at(2) };
  await other.workspace(edit, 404);
  const edited = await seller.workspace(edit);
  const fixed = edited.campaigns[0];
  assert.equal(fixed.title, edit.title);
  assert.equal(fixed.history[0].action, "edited");
  assert.equal(edited.wallet.held, 15000);
  await seller.workspace(edit, 409);
  await seller.workspace({ action: "removeChannel", id: channel.id });
  assert.equal((await seller.workspace()).campaigns[0].channelUrl, application.channelUrl);
  await admin.workspace({ action: "changeStatus", id: campaign.id, status: "approved", expectedRevision: campaign.history[0].id }, 409);
  await admin.workspace({ action: "changeStatus", id: campaign.id, status: "approved", expectedRevision: fixed.history[0].id, memo: "관리자 내부 검수 기록" });
  await seller.workspace({ ...edit, expectedRevision: fixed.history[0].id }, 409);
  await admin.workspace({ action: "changeStatus", id: campaign.id, status: "scheduled" });
  await admin.workspace({ action: "changeStatus", id: campaign.id, status: "live" });
  await admin.workspace({ action: "saveMetrics", id: campaign.id, clicks: 1000, visits: 90, orders: 9, revenue: 120000 });
  await admin.workspace({ action: "changeStatus", id: campaign.id, status: "completed" });
  const settled = await seller.workspace();
  const report = settled.campaigns[0];
  assert.equal(report.revenue, 120000);
  assert.equal(report.status, "completed");
  assert.equal(report.providerReference, null);
  assert.ok(report.history.every(({ internalNote, actor }) => internalNote === undefined && actor === undefined));
  assert.equal(settled.wallet.held, 0);
  assert.equal(settled.wallet.totalSpent, 15000);

  await other.workspace({ action: "saveCatalog", id: "live", price: 17000, enabled: true }, 403);
  await admin.workspace({ action: "saveCatalog", id: "live", price: 17000, enabled: true });
  assert.match(await guest.request("/products/ads"), /17,000/);
  await seller.workspace({ ...draft(), offerId: "live", expectedPrice: 15000 }, 409);
  await admin.workspace({ action: "saveCatalog", id: "live", price: 17000, enabled: false });
  assert.doesNotMatch(await guest.request("/products/ads"), /LIVE BOOSTER/);
  await seller.workspace({ ...draft(), offerId: "live", expectedPrice: 17000 }, 409);
  assert.equal((await seller.workspace()).campaigns.find(({ id }) => id === report.id).price, 15000);
  await admin.workspace({ action: "saveCatalog", id: "live", price: 17000, enabled: true });
  const beforeCancel = await seller.workspace({ ...draft(), title: "취소 검증", offerId: "live", expectedPrice: 17000 });
  const cancellable = beforeCancel.campaigns.find(({ title }) => title === "취소 검증");
  assert.equal(beforeCancel.wallet.held, 17000);
  const cancelled = await seller.workspace({ action: "changeStatus", id: cancellable.id, status: "cancelled", memo: "운영자에게 위장할 수 없는 입력" });
  assert.equal(cancelled.wallet.held, 0);
  assert.equal(cancelled.campaigns.find(({ id }) => id === cancellable.id).adminMemo, "");

  const quote = (await seller.workspace({ ...draft(), title: "견적 검증", offerId: "quiz", expectedPrice: null })).campaigns.find(({ title }) => title === "견적 검증");
  await admin.workspace({ action: "changeStatus", id: quote.id, status: "approved", price: 25000 });
  await admin.workspace({ action: "changeStatus", id: quote.id, status: "scheduled" }, 409);
  assert.equal((await seller.workspace({ action: "payQuote", id: quote.id })).wallet.held, 25000);
  await admin.workspace({ action: "changeStatus", id: quote.id, status: "cancelled" }, 400);
  await admin.workspace({ action: "changeStatus", id: quote.id, status: "cancelled", memo: "일정 조정 후 재신청 안내" });
  assert.equal((await seller.workspace()).campaigns.find(({ id }) => id === quote.id).adminMemo, "일정 조정 후 재신청 안내");
  assert.equal((await seller.workspace()).wallet.held, 0);

  // 방송 시작 시각이 지난 신청은 승인하거나 견적을 결제할 수 없고, 취소는 할 수 있다.
  const latePair = [];
  for (const title of ["지난 견적 결제", "지난 신청 승인"]) {
    latePair.push((await seller.workspace({ ...draft(), title, offerId: "quiz", expectedPrice: null })).campaigns.find((item) => item.title === title).id);
  }
  await admin.workspace({ action: "changeStatus", id: latePair[0], status: "approved", price: 25000 });
  const clock = new DatabaseSync(join(dataDir, "liveboost.sqlite"));
  try {
    clock.exec("PRAGMA busy_timeout=3000");
    for (const id of latePair) clock.prepare("UPDATE campaigns SET startsAt=? WHERE id=?").run(new Date(Date.now() - 1000).toISOString(), id);
  } finally { clock.close(); }
  await seller.workspace({ action: "payQuote", id: latePair[0] }, 409);
  await admin.workspace({ action: "changeStatus", id: latePair[1], status: "approved", price: 25000 }, 409);
  assert.equal((await seller.workspace()).wallet.held, 0);
  for (const id of latePair) await seller.workspace({ action: "changeStatus", id, status: "cancelled" });

  assert.equal((await seller.workspace({ action: "buyMembership", planId: "basic", expectedPrice: 99000 })).membership.remaining, 4);
  await admin.workspace({ action: "saveCatalog", id: "basic", price: 109000, enabled: false });
  const slot = await seller.workspace({ ...draft(), title: "슬롯 검증", offerId: "membership", slots: 2 });
  assert.equal(slot.membership.remaining, 2);
  const reserved = slot.campaigns.find(({ title }) => title === "슬롯 검증");
  await seller.workspace({ ...edit, id: reserved.id, expectedRevision: reserved.history[0].id, startsAt: at(35) }, 409);
  await admin.workspace({ action: "changeStatus", id: reserved.id, status: "rejected", memo: "검증용 반려" });
  assert.equal((await seller.workspace()).membership.remaining, 4);
  console.log("검수와 편집 충돌, 예치·반환·차감, 성과, 판매가 변경, 견적과 슬롯 검증 통과");

  await seller.workspace({ action: "requestRefund", paymentId: card.payment.id, reason: "검증용 환불 요청" });
  const sql = new DatabaseSync(join(dataDir, "liveboost.sqlite"));
  try {
    // DB에는 로그인 쿠키 원문이 아니라 해시만 저장돼야 한다.
    assert.ok(seller.session().length >= 40);
    assert.equal(Number(sql.prepare("SELECT COUNT(*) AS total FROM sessions WHERE token=?").get(seller.session()).total), 0);
    sql.exec("PRAGMA busy_timeout=3000; BEGIN IMMEDIATE");
    const insert = sql.prepare(`INSERT INTO payments(id,ownerId,orderId,orderName,amount,method,provider,status,requestedAt,updatedAt)
      VALUES(?,?,?,?,10000,'card','mock','failed',?,?)`);
    const future = new Date(Date.now() + 1000).toISOString();
    for (let i = 0; i < 205; i++) insert.run(`fixture-${i}`, otherId, `fixture-order-${i}`, "결제 목록 검증", future, future);
    sql.exec("COMMIT");
  } finally { sql.close(); }
  const queue = (await admin.workspace()).admin;
  assert.equal(queue.payments.length, 200);
  assert.ok(!queue.payments.some(({ id }) => id === card.payment.id));
  assert.ok(queue.pendingPayments.some(({ id }) => id === card.payment.id));
  await admin.workspace({ action: "rejectRefund", paymentId: card.payment.id }, 400);
  await admin.workspace({ action: "rejectRefund", paymentId: card.payment.id, memo: "검증용 안내" });
  assert.equal((await seller.workspace()).payments.find(({ id }) => id === card.payment.id).refundResponse, "검증용 안내");
  const refund = { action: "refundCharge", paymentId: card.payment.id, reason: "부분 환불 검증" };
  await Promise.all([admin.workspace({ ...refund, amount: 12000 }), admin.workspace({ ...refund, amount: 13000 })]);
  const paymentState = await seller.workspace();
  assert.equal(paymentState.payments.find(({ id }) => id === card.payment.id).refundedAmount, 25000);
  assert.equal(paymentState.wallet.totalRefunded, 25000);
  assert.equal(paymentState.wallet.balance, 320000 - 15000 - 99000 - 25000);

  await seller.workspace({ action: "signOut" });
  assert.equal((await seller.workspace()).user, null);
  await seller.workspace(auth(sellerEmail, newPassword));
  const inquiry = await seller.service({ action: "open", title: "문의 검증", body: "테스트 문의 내용", name: "검증 셀러", email: sellerEmail, category: "ads", code: randomUUID(), consent: true }, 201);
  assert.equal((await admin.workspace()).admin.stats.pendingInquiries, 1);
  await other.service({ action: "read", id: inquiry.id }, 404);
  await admin.service({ action: "adminReply", id: inquiry.id, mode: "note", body: "내부 확인 기록" });
  await admin.service({ action: "adminReply", id: inquiry.id, mode: "reply", body: "공개 답변입니다" });
  assert.deepEqual((await seller.service({ action: "read", id: inquiry.id })).messages.map(({ author }) => author), ["visitor", "support"]);
  const settings = { action: "document", kind: "terms", mode: "publish", body: "검증용 이용약관" };
  await seller.service(settings, 403);
  await admin.service(settings);
  assert.match(await guest.request("/information/terms"), /검증용 이용약관/);
  const notices = await admin.service({ action: "notice", mode: "publish", title: "검증용 공지", body: "공지 본문" });
  assert.match(await guest.request(`/information/notices/${notices.notices[0].id}`), /공지 본문/);
  await admin.workspace({ action: "setSellerAccess", sellerId, status: "suspended", reason: "검증용 접근 제한" });
  assert.equal((await seller.workspace()).user, null);
  assert.equal((await secondSession.workspace()).user, null);
  await seller.workspace(auth(sellerEmail, newPassword), 403);
  await admin.workspace({ action: "setSellerAccess", sellerId, status: "restored", reason: "검증용 접근 재개" });
  const restored = await seller.workspace(auth(sellerEmail, newPassword));
  assert.equal(restored.wallet.balance, paymentState.wallet.balance);
  assert.equal((await admin.workspace()).admin.sellers.find(({ id }) => id === sellerId).accessHistory.length, 2);
  assert.equal((await guest.workspace({ action: "demo", role: "seller" })).user.demo, true);
  console.log("오래된 결제와 동시 환불, 문의·사이트 관리, 제한·재개 및 데이터 보존 검증 통과");
}

async function verifyAgency(app, dataDir) {
  const admin = client(app.base);
  const agency = client(app.base);
  const foreignAgency = client(app.base);
  const affiliate = client(app.base);
  const direct = client(app.base);
  const guest = client(app.base);
  const memberFields = { name: "소속 셀러", platforms: ["그립 (Grip)"], password: randomUUID() };
  const agencyFields = { action: "signUpAgency", name: "검증 에이전시", password: randomUUID() };
  await admin.workspace(auth(adminEmail, adminPassword));
  const created = await agency.workspace({ ...agencyFields, email: "agency-verification@example.test" }, 201);
  const other = await foreignAgency.workspace({ ...agencyFields, email: "agency-other@example.test" }, 201);
  assert.equal(created.user.role, "agency");
  assert.ok(created.user.avatar >= 1 && created.user.avatar <= 30);
  await agency.workspace({ action: "updateProfile", name: "수정한 에이전시", avatar: 30 });
  assert.equal((await agency.workspace()).user.avatar, 30);
  const invite = await guest.request(`/join/${created.agency.inviteKey}`);
  assert.match(invite, /readonly/i);
  assert.match(invite, new RegExp(created.agency.code));
  const joined = await affiliate.workspace({
    ...memberFields, action: "signUp", email: "invite-verification@example.test", inviteKey: created.agency.inviteKey, agencyCode: other.agency.code,
  }, 201);
  assert.equal(joined.user.agencyName, "수정한 에이전시");
  assert.ok(joined.user.avatar >= 1 && joined.user.avatar <= 30);
  await affiliate.workspace({ action: "updateProfile", ...memberFields, avatar: 21 });
  assert.equal((await affiliate.workspace()).user.avatar, 21);
  await affiliate.workspace({ action: "updateProfile", ...memberFields, avatar: 31 }, 400);
  await agency.workspace({ ...memberFields, action: "agencyRegisterSeller", email: "agency-entered@example.test" });
  const manual = client(app.base);
  await manual.workspace({ ...memberFields, action: "signUp", agencyCode: created.agency.code.toLowerCase(), email: "agency-code@example.test" }, 201);
  assert.equal((await agency.workspace()).agency.sellers.length, 3);
  const directState = await direct.workspace({ ...memberFields, action: "signUp", agencyCode: "", email: "direct-pricing@example.test" }, 201);
  assert.equal(directState.user.agencyId, null);
  await guest.workspace({ ...memberFields, action: "signUp", inviteKey: "invalid", email: "invalid-invite@example.test" }, 400);
  const publicHost = "liveboost-verification.example.test";
  const publicSignup = { ...memberFields, action: "signUp", inviteKey: created.agency.inviteKey, email: "public-invite@example.test" };
  assert.equal((await requestWithHost(app.base, publicHost, "https://unconfigured.example.test", publicSignup)).status, 403);
  const publicAccount = await requestWithHost(app.base, publicHost, `https://${publicHost}`, publicSignup);
  assert.equal(publicAccount.status, 201);
  assert.equal(publicAccount.body.user.agencyName, "수정한 에이전시");
  assert.match(publicAccount.headers["set-cookie"][0], /; Secure/i);
  assert.equal((await requestWithHost(app.base, publicHost, `https://${publicHost}`, { action: "demo", role: "agency" })).status, 403);
  assert.equal((await requestWithHost(app.base, configuredPreviewHost, `https://${configuredPreviewHost}`, { action: "demo", role: "admin" })).status, 403);
  assert.equal((await requestWithHost(app.base, publicHost, `https://${publicHost}`, {}, webhook)).status, 403);
  await affiliate.workspace({ action: "createCharge", amount: 10000, method: "card" }, 403);
  await affiliate.workspace({ ...draft(), offerId: "live" }, 403);
  await affiliate.workspace({ action: "buyMembership", planId: "basic" }, 403);
  assert.equal((await guest.workspace({ action: "demo", role: "agency" })).user.role, "agency");

  const seller = (await agency.workspace()).agency.sellers.find(({ email }) => email === "invite-verification@example.test");
  const id = "live";
  const terms = { provider: "mock", unitCost: 100, minQuantity: 2, maxQuantity: 6 };
  await admin.workspace({ action: "saveCatalog", id, price: 200, enabled: true, agencyPrice: 150, minQuantity: 1, maxQuantity: 9, media: terms });
  const publicPrice = (await direct.workspace()).catalog.find((offer) => offer.id === id);
  assert.deepEqual([publicPrice.price, publicPrice.minQuantity, publicPrice.maxQuantity], [200, 2, 6]);
  assert.equal(publicPrice.agencyPrice, undefined);
  assert.equal(publicPrice.media, undefined);
  await admin.workspace({ action: "saveSellerPrice", sellerId: seller.id, offerId: id, price: 250 });
  await admin.workspace({ action: "saveSellerPrice", sellerId: seller.id, offerId: id, price: 130 }, 400);
  const agencyDraft = { ...draft(), title: "에이전시 가격 검증", sellerId: seller.id, offerId: id, expectedPrice: 150, quantity: 2 };
  await foreignAgency.workspace(agencyDraft, 404);
  await agency.workspace(agencyDraft, 409);
  const prepaid = await charge(agency, "card", 10000);
  await foreignAgency.workspace({ action: "saveAgencyAdBudget", sellerId: seller.id, limit: 1000 }, 404);
  await agency.workspace({ action: "saveAgencyAdBudget", sellerId: seller.id, limit: 299 });
  await agency.workspace(agencyDraft, 409);
  await agency.workspace({ action: "saveAgencyAdBudget", sellerId: seller.id, limit: 1000 });
  assert.equal(prepaid.payment.status, "paid");
  await agency.workspace({ ...agencyDraft, quantity: 1 }, 400);
  await agency.workspace({ ...agencyDraft, quantity: 7 }, 400);
  const applied = await agency.workspace(agencyDraft);
  assert.equal(applied.agency.sellers.find(({ id }) => id === seller.id).monthAllocated, 300);
  const item = applied.campaigns.find(({ title }) => title === agencyDraft.title);
  assert.equal(applied.wallet.held, 300);
  assert.equal(item.price, 500);
  assert.equal(item.unitCost, undefined);
  assert.equal((await affiliate.workspace()).campaigns[0].chargedAmount, 0);
  await agency.workspace({ action: "changeStatus", id: item.id, status: "approved" }, 409);
  await foreignAgency.workspace({ action: "changeStatus", id: item.id, status: "scheduled" }, 404);
  await admin.workspace({ action: "changeStatus", id: item.id, status: "approved" });
  await agency.workspace({ action: "changeStatus", id: item.id, status: "scheduled" });
  await agency.workspace({ action: "changeStatus", id: item.id, status: "live" });
  await agency.workspace({ action: "changeStatus", id: item.id, status: "completed" });
  const final = await agency.workspace();
  assert.equal(final.wallet.held, 0);
  assert.equal(final.wallet.totalSpent, 300);
  assert.equal(final.wallet.balance, 9700);
  const overview = (await admin.workspace()).admin;
  const managed = overview.agencies.find(({ name }) => name === "수정한 에이전시");
  assert.equal(managed.grossCommission, 200);
  const activity = await admin.request(`${workspace}?member=${managed.id}`);
  assert.equal(activity.campaigns[0].unitCost, 100);
  assert.equal(activity.campaigns[0].status, "completed");
  assert.equal(activity.wallet.balance, 9700);
  await foreignAgency.request(`${workspace}?member=${managed.id}`, undefined, 403);
  assert.equal((await admin.request(`${workspace}?member=${seller.id}`)).campaigns[0].id, item.id);
  const cancel = await agency.workspace({ ...agencyDraft, requestKey: randomUUID(), title: "에이전시 취소 검증" });
  const unspent = cancel.campaigns.find(({ title }) => title === "에이전시 취소 검증");
  const returned = await agency.workspace({ action: "changeStatus", id: unspent.id, status: "cancelled" });
  assert.equal(returned.wallet.balance, 9700);
  assert.equal(returned.wallet.held, 0);
  await charge(direct, "card", 10000);
  const directResult = await direct.workspace({ ...draft(), offerId: id, expectedPrice: 200, quantity: 2 });
  assert.equal(directResult.wallet.held, 400);
  assert.equal(directResult.campaigns[0].price, 400);
  const directId = overview.sellers.find(({ email }) => email === "direct-pricing@example.test").id;
  await admin.workspace({ action: "saveSellerPrice", sellerId: directId, offerId: id, price: 220 });
  const overrideResult = await direct.workspace({ ...draft(), title: "개별가 검증", offerId: id, expectedPrice: 220, quantity: 2 });
  assert.equal(overrideResult.campaigns.find(({ title }) => title === "개별가 검증").chargedAmount, 440);
  await admin.workspace({ action: "saveSellerPrice", sellerId: directId, offerId: id, price: null });
  await admin.workspace({ action: "saveCatalog", id, price: null, agencyPrice: null, enabled: true });
  const bespoke = await direct.workspace({ ...draft(), title: "견적 전환 검증", offerId: id, expectedPrice: null, quantity: 2 });
  assert.equal(bespoke.campaigns.find(({ title }) => title === "견적 전환 검증").billing, "unpaid");

  // 에이전시 이용 제한: 로그인과 새 셀러 초대가 막히고, 재개하면 충전금이 그대로 남아 있다.
  const agencyId = overview.agencies.find(({ email }) => email === "agency-verification@example.test").id;
  const before = (await agency.workspace()).wallet;
  await direct.workspace({ action: "setSellerAccess", sellerId: agencyId, status: "suspended", reason: "권한 없음" }, 403);
  await admin.workspace({ action: "setSellerAccess", sellerId: agencyId, status: "suspended", reason: "에이전시 제한 검증" });
  assert.equal((await agency.workspace()).user, null);
  await agency.workspace(auth("agency-verification@example.test", agencyFields.password), 403);
  await guest.workspace({ ...memberFields, action: "signUp", inviteKey: created.agency.inviteKey, email: "suspended-invite@example.test" }, 400);
  await admin.workspace({ action: "setSellerAccess", sellerId: agencyId, status: "restored", reason: "에이전시 재개 검증" });
  assert.deepEqual((await agency.workspace(auth("agency-verification@example.test", agencyFields.password))).wallet, before);
  assert.deepEqual((await admin.workspace()).admin.agencies.find(({ id: key }) => key === agencyId).accessHistory.map(({ action }) => action), ["restored", "suspended"]);

  // 입금 기한이 지난 가상계좌: 만료 처리하고 새 입금을 막되, PG가 확인한 입금은 한 번만 적립한다.
  const depositor = client(app.base);
  await depositor.workspace({ ...memberFields, action: "signUp", email: "overdue-deposit@example.test" }, 201);
  const overdue = await charge(depositor, "virtual_account", 30000);
  const active = await charge(depositor, "virtual_account", 10000);
  const sql = new DatabaseSync(join(dataDir, "liveboost.sqlite"));
  try {
    sql.exec("PRAGMA busy_timeout=3000");
    for (const table of ["payments", "mock_pg_transactions"]) {
      sql.prepare(`UPDATE ${table} SET virtualAccount=json_set(virtualAccount,'$.dueAt',?) WHERE orderId=?`).run(new Date(Date.now() - 1000).toISOString(), overdue.input.orderId);
    }
  } finally { sql.close(); }
  const expired = await depositor.workspace();
  assert.equal(expired.payments.find(({ orderId }) => orderId === overdue.input.orderId).status, "expired");
  assert.equal(expired.payments.find(({ orderId }) => orderId === active.input.orderId).status, "waiting_deposit");
  assert.equal(expired.wallet.balance, 0);
  await depositor.request(mock, { action: "deposit", paymentKey: overdue.input.paymentKey }, 409);
  const late = JSON.stringify({ type: "deposit_confirmed", paymentKey: overdue.input.paymentKey, orderId: overdue.input.orderId, amount: 30000 });
  const lateHeaders = { "x-mockpg-signature": createHmac("sha256", webhookSecret).update(late).digest("hex") };
  assert.equal((await depositor.request(webhook, late, 200, lateHeaders)).duplicate, undefined);
  assert.equal((await depositor.request(webhook, late, 200, lateHeaders)).duplicate, true);
  assert.equal((await depositor.workspace()).wallet.balance, 30000);
  console.log("랜덤 프로필과 초대 고정, 선택 코드·직접 등록, 매체 수량·셀러 개별가, 에이전시 선충전·집행·취소·회원 이력 검증 통과");
}

async function verifyAdOperations(app) {
  const seller = client(app.base);
  const other = client(app.base);
  const admin = client(app.base);
  const guest = client(app.base);
  await admin.workspace(auth(adminEmail, adminPassword));
  await guest.request(`${ads}?offer=start`, undefined, 401);
  assert.match(await guest.request("/products/ads/live-quick"), /집행 상담하기/);
  assert.match(await guest.request("/apply/shorts"), /라이브부스트/);
  for (const [account, email] of [[seller, "ad-wizard@example.test"], [other, "ad-foreign@example.test"]]) {
    await account.workspace({ action: "signUp", name: email, email, password: randomUUID(), platforms: ["그립 (Grip)"] }, 201);
  }
  await charge(seller, "card", 100000);
  const before = (await seller.workspace()).wallet;
  const current = await admin.request(`${ads}?offer=start`);
  const next = await admin.request(ads, { action: "saveRule", offer: "start", version: current.form.version, form: current.form,
    operations: { ...current.operations, code: "admin-only-code" },
  });
  assert.equal(next.form.version, current.form.version + 1);
  await admin.request(ads, { action: "saveRule", offer: "start", version: current.form.version, form: current.form, operations: current.operations }, 409);
  const assetUpload = await seller.media(`${ads}?filename=creative.png`, {
    method: "POST", headers: { "Content-Type": "application/octet-stream" },
    body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMB/6Xja9kAAAAASUVORK5CYII=", "base64"),
  });
  assert.equal(assetUpload.status, 201);
  const { asset } = await assetUpload.json();
  const part = await seller.media(`${ads}?asset=${asset.id}`, { headers: { Range: "bytes=0-7" } });
  assert.equal(part.status, 206);
  assert.equal((await part.arrayBuffer()).byteLength, 8);
  assert.equal((await other.media(`${ads}?asset=${asset.id}`)).status, 404);
  const application = { version: next.form.version, answers: { product: "패키지 판매 상품", alert: "방송 시작 전 알림 신청" }, assetId: asset.id };
  const request = { ...draft(), title: "부분 집행 패키지 검증", offerId: "start", expectedPrice: 39000, expectedTotal: 39000, application };
  await seller.request(ads, { action: "saveDraft", offer: "start", draft: { ...application, step: 2, values: { title: request.title }, requestKey: request.requestKey } });
  assert.deepEqual((await seller.workspace()).wallet, before);
  const draftState = await seller.request(`${ads}?offer=start`);
  assert.equal(draftState.draft.answers.alert, application.answers.alert);
  assert.equal(draftState.operations, undefined);
  await seller.workspace({ ...request, application: { ...application, version: 1 } }, 409);
  await seller.workspace({ ...request, application: { ...application, answers: { product: "누락 예시" } } }, 400);
  const placed = await seller.workspace(request);
  const id = placed.result.campaignId;
  assert.equal(placed.wallet.held, 39000);
  const repeated = await seller.workspace(request);
  assert.equal(repeated.result.campaignId, id);
  assert.equal(repeated.wallet.held, 39000);
  assert.equal((await seller.request(`${ads}?offer=start`)).draft, null);
  await other.request(`${ads}?campaign=${id}`, undefined, 404);
  const adminView = (await admin.request(`${ads}?campaign=${id}`)).campaign;
  assert.deepEqual(adminView.deliveries.map(({ name }) => name), ["라이브 부스터", "라이브 알리미"]);
  const [live, alert] = adminView.deliveries;
  const review = (status, revision, message) => admin.request(ads, { action: "updateDelivery", campaign: id,
    delivery: live.id, revision, key: randomUUID(), status, message });
  const reviewing = await review("reviewing", live.updatedAt);
  const correction = await review("needs_changes", reviewing.campaign.deliveries[0].updatedAt, "판매 상품명을 정확히 입력해 주세요.");
  assert.equal(correction.campaign.deliveries[0].history[0].message, "판매 상품명을 정확히 입력해 주세요.");
  const revisable = (await seller.request(`${ads}?campaign=${id}`)).campaign.revision;
  const revised = await seller.request(ads, { action: "revise", campaign: id, revision: revisable.key,
    answers: { ...application.answers, product: "검수 수정 후 상품명" }, assetId: asset.id });
  assert.equal(revised.campaign.deliveries[0].status, "reviewing");
  assert.equal((await seller.workspace()).wallet.held, 39000);
  const decision = { action: "updateDelivery", campaign: id, delivery: alert.id, revision: alert.updatedAt, key: randomUUID(), status: "rejected", actualCost: 0 };
  await admin.request(ads, decision);
  await admin.request(ads, decision);
  await seller.request(ads, { ...decision, offer: "start" }, 403);
  for (const status of ["approved", "scheduled", "live", "completed"]) await admin.workspace({ action: "changeStatus", id, status });
  assert.equal((await seller.workspace()).wallet.held, 39000);
  const after = (await admin.request(`${ads}?campaign=${id}`)).campaign;
  const aired = after.deliveries.find((delivery) => delivery.id === live.id);
  await admin.request(ads, { action: "updateDelivery", campaign: id, delivery: aired.id, revision: aired.updatedAt, key: randomUUID(),
    status: "completed", actualCost: 4000, metrics: { clicks: 55, impressions: 1000, liveViewers: null }, note: "관리자 전용 점검" });
  const settlement = { action: "settle", campaign: id, charge: 13000 };
  await admin.request(ads, settlement);
  await admin.request(ads, settlement);
  await admin.request(ads, { ...settlement, charge: 14000 }, 409);
  const paid = await seller.workspace();
  assert.equal(paid.wallet.balance, before.balance - 13000);
  assert.equal(paid.wallet.held, 0);
  assert.equal(paid.ledger.filter(({ refId, type }) => refId === id && type === "capture").length, 1);
  const publicResult = (await seller.request(`${ads}?campaign=${id}`)).campaign;
  assert.equal(publicResult.settledBilled, 13000);
  assert.equal(publicResult.deliveries[0].metrics.clicks, 55);
  assert.equal(publicResult.deliveries[0].metrics.liveViewers, undefined);
  assert.equal(publicResult.deliveries[0].internal, undefined);
  assert.equal(publicResult.admin, undefined);
  assert.doesNotMatch(JSON.stringify(publicResult), /관리자 전용 점검|admin-only-code|mock-/);
  const brand = await admin.request(`${ads}?offer=brand`);
  const liveRule = await admin.request(ads, { action: "saveRule", offer: "brand", version: brand.form.version, form: brand.form,
    operations: { ...brand.operations, mode: "live", code: "internal-brand-code", statusMap: { SCREENING: "reviewing" } },
  });
  await admin.workspace({ action: "saveCatalog", id: "brand", price: 2000, enabled: true });
  const brandDraft = await seller.workspace({ ...draft(), offerId: "brand", expectedPrice: 2000, application: {
    version: liveRule.form.version, answers: { brand: "테스트 브랜드", objective: "노출 확인" },
  } });
  const brandId = brandDraft.result.campaignId;
  const { deliveries: [brandDelivery] } = (await admin.request(`${ads}?campaign=${brandId}`)).campaign;
  const linked = await admin.request(ads, { action: "updateDelivery", campaign: brandId, delivery: brandDelivery.id, key: randomUUID(),
    revision: brandDelivery.updatedAt, status: "queued", externalStatus: "SCREENING", reference: "987654:123456",
  });
  assert.equal(linked.campaign.deliveries[0].status, "reviewing");
  await admin.request(ads, { action: "syncDelivery", campaign: brandId, delivery: brandDelivery.id, key: randomUUID() }, 502);
  const failed = (await admin.request(`${ads}?campaign=${brandId}`)).campaign.deliveries[0];
  assert.match(failed.history[0].detail, /configuration/);
  assert.equal(failed.syncedAt, null);
  await seller.workspace({ action: "changeStatus", id: brandId, status: "cancelled" }, 409);
  await admin.request(ads, { action: "updateDelivery", campaign: brandId, delivery: brandDelivery.id, key: randomUUID(),
    revision: failed.updatedAt, status: "cancelled", externalStatus: "", reference: "987654:123456",
  });
  await admin.workspace({ action: "changeStatus", id: brandId, status: "rejected", memo: "외부 취소 확인" });
  assert.equal((await seller.workspace()).wallet.held, 0);
  assert.doesNotMatch(JSON.stringify((await seller.request(`${ads}?campaign=${brandId}`)).campaign), /987654|internal-brand-code|SCREENING|configuration/);
  // 신청에 쓴 소재는 지울 수 없고, 쓰지 않은 소재는 올린 계정만 지울 수 있다.
  const spare = (await (await seller.media(`${ads}?filename=spare.png`, {
    method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMB/6Xja9kAAAAASUVORK5CYII=", "base64"),
  })).json()).asset;
  await seller.request(ads, { action: "deleteAsset", asset: asset.id }, 409);
  await other.request(ads, { action: "deleteAsset", asset: spare.id }, 404);
  assert.deepEqual((await seller.request(ads, { action: "deleteAsset", asset: spare.id })).assets.map(({ id }) => id), [asset.id]);
  // 시작 일시를 희망 종료 일시 이후로 바꿀 수 없다.
  await admin.workspace({ action: "saveCatalog", id: "time", price: 5000, enabled: true });
  const timed = await seller.workspace({ ...draft(), offerId: "time", application: { version: 1, answers: { endTime: at(3), placement: "메인 지면" } } });
  const timedCampaign = timed.campaigns.find(({ id }) => id === timed.result.campaignId);
  const move = (startsAt, expected) => seller.workspace({ ...draft(), action: "updateCampaign", id: timedCampaign.id, expectedRevision: timedCampaign.history[0].id, startsAt }, expected);
  await move(at(4), 409);
  await move(at(2));
  console.log("상품 상세와 버전별 양식, 임시 저장·소재 접근 제한, 패키지 부분 집행·단일 정산 검증 통과");
}

async function verifyNativeLogin(base) {
  for (const [role, page] of [["admin", "/admin"], ["agency", "/agency"], ["seller", "/dashboard"]]) {
    const response = await fetch(base + workspace, {
      method: "POST", redirect: "manual", headers: { Origin: base },
      body: new URLSearchParams({ action: "demo", role, next: "//example.invalid" }),
    });
    assert.equal(response.status, 303);
    assert.equal(new URL(response.headers.get("location"), base).href, base + page);
    const cookie = response.headers.getSetCookie()[0].split(";")[0];
    assert.equal((await (await fetch(base + workspace, { headers: { cookie } })).json()).user.role, role);
  }
  const denied = await fetch(base + workspace, { method: "POST", redirect: "manual",
    headers: { Origin: "https://other.example.test" }, body: new URLSearchParams({ action: "demo", role: "admin" }) });
  assert.equal(denied.status, 403);
}

async function prepareManualSettlement(app) {
  const admin = client(app.base);
  const agency = client(app.base);
  const seller = client(app.base);
  await admin.workspace(auth(adminEmail, adminPassword));
  const agencyEmail = "commission-check@example.test";
  const password = randomUUID();
  const state = await agency.workspace({ action: "signUpAgency", email: agencyEmail, password, name: "할증 검증" }, 201);
  await seller.workspace({ action: "signUp", name: "수동 접수 셀러", email: "manual-check@example.test", password,
    platforms: ["그립 (Grip)"], inviteKey: state.agency.inviteKey }, 201);
  const sellerId = (await agency.workspace()).agency.sellers[0].id;
  const agencyId = (await admin.workspace()).admin.agencies.find((row) => row.email === agencyEmail).id;
  await admin.workspace({ action: "adjustWallet", sellerId: agencyId, amount: 1000, memo: "격리 DB 가상 잔액" });

  const premium = { action: "saveCatalog", id: "premium", price: 32100, enabled: true };
  assert.match(await seller.request("/products/ads/premium"), /집행 상담하기/);
  await admin.workspace(premium, 409);
  await admin.workspace({ ...premium, kind: "ad" });
  const settings = (await seller.workspace()).catalog;
  assert.equal(settings.find((item) => item.id === "premium").price, 32100);
  assert.equal(settings.find((item) => item.id === "premium-plan").price, 799000);
  await admin.workspace({ ...premium, id: "premium-plan", kind: "plan", price: 888000 });
  await admin.workspace({ ...premium, kind: "ad", enabled: false });
  assert.match(await seller.request("/products/ads/premium"), /집행 상담하기/);
  assert.match(await seller.request("/products/membership"), /888,000원/);

  await admin.workspace({ action: "saveCatalog", id: "alert", enabled: true, price: 200, agencyPrice: 150 });
  const rule = await admin.request(ads + "?offer=alert");
  const saved = await admin.request(ads, { action: "saveRule", offer: "alert", version: rule.form.version, form: rule.form,
    operations: { ...rule.operations, mode: "manual", settlement: "fixed", surchargeBps: 1000 } });
  const request = { ...draft(), sellerId, offerId: "alert", expectedTotal: 165,
    application: { version: saved.form.version, answers: { product: "검증 상품", alert: "방송 일정 알림" } } };
  const placed = await agency.workspace(request);
  const id = placed.result.campaignId;
  const view = async () => (await admin.request(ads + "?campaign=" + id)).campaign;
  const item = (await view()).deliveries[0];
  const operation = { campaign: id, delivery: item.id };
  const change = async (status, extra = {}) => admin.request(ads, { ...operation, action: "updateDelivery", status,
    key: randomUUID(), revision: (await view()).deliveries[0].updatedAt, ...extra });
  await admin.workspace({ action: "changeStatus", id, status: "approved" });
  assert.equal((await view()).deliveries[0].status, "queued");
  await change("approved", { reference: "manual-confirmation", reportReference: "901:12", metrics: { orders: 0 } });
  const sync = { ...operation, action: "syncDelivery", key: randomUUID() };
  await admin.request(ads, sync, 502);
  await admin.request(ads, sync, 502);
  assert.equal((await view()).deliveries[0].syncedAt, null);
  await change("scheduled");
  await agency.workspace({ action: "changeStatus", id, status: "scheduled" });
  await change("live");
  const live = await agency.workspace({ action: "changeStatus", id, status: "live" });
  assert.equal(live.wallet.totalSpent, 0);
  assert.equal(live.wallet.held, 165);
  await change("completed");
  await agency.workspace({ action: "changeStatus", id, status: "completed" });
  const settle = { campaign: id, action: "settle", charge: 165 };
  await admin.request(ads, settle, 409);
  await change("completed", { actualCost: 100 });
  await admin.request(ads, settle, 409);
  assert.equal((await agency.workspace()).wallet.held, 165);
  return { operation, agencyId, agencyEmail, password, settle };
}

async function verifyConfirmedSettlement(app, dataDir, scenario) {
  const { operation, agencyId, agencyEmail, password, settle } = scenario;
  const admin = client(app.base);
  const agency = client(app.base);
  await admin.workspace(auth(adminEmail, adminPassword));
  await agency.workspace(auth(agencyEmail, password));
  const sync = { ...operation, action: "syncDelivery", key: randomUUID() };
  const first = (await admin.request(ads, sync)).campaign.deliveries[0];
  assert.deepEqual(first.metrics, { orders: 0, clicks: 11, impressions: 80 });
  assert.ok(first.syncedAt);
  assert.deepEqual(first.internal.reportMetricKeys.sort(), ["clicks", "impressions"]);
  await admin.request(ads, { ...operation, action: "updateDelivery", revision: first.updatedAt, status: first.status,
    key: randomUUID(), metrics: { clicks: 3 } }, 409);
  assert.equal((await admin.request(ads, sync)).campaign.deliveries[0].syncedAt, first.syncedAt);
  const second = (await admin.request(ads, { ...sync, key: randomUUID() })).campaign.deliveries[0];
  assert.deepEqual(second.metrics, { orders: 0, impressions: 80 });
  const publicView = await agency.request(ads + "?campaign=" + settle.campaign);
  assert.doesNotMatch(JSON.stringify(publicView), /901:12|manual-confirmation|reportReference/);
  await admin.request(ads, { ...settle, charge: 100 }, 400);
  const finalized = (await admin.request(ads, settle)).campaign;
  assert.equal(finalized.admin.actualCost, 100);
  await admin.request(ads, settle);
  const paid = await agency.workspace();
  assert.equal(paid.wallet.held, 0);
  assert.equal(paid.wallet.totalSpent, 165);
  assert.equal(paid.campaigns[0].price - paid.campaigns[0].chargedAmount, 55);
  assert.equal((await admin.workspace()).admin.agencies.find((a) => a.id === agencyId).grossCommission, 55);
  await admin.request(ads, { ...sync, key: randomUUID() }, 409);

  // Recreate the missing-cost state that older versions allowed after final settlement.
  const connection = new DatabaseSync(join(dataDir, "liveboost.sqlite"));
  try {
    connection.prepare("UPDATE ad_deliveries SET actualCost=NULL WHERE id=?").run(operation.delivery);
    connection.prepare("UPDATE ad_applications SET actualCost=NULL WHERE campaignId=?").run(operation.campaign);
  } finally { connection.close(); }
  const repair = { ...operation, action: "completeSettlementCost", key: randomUUID(), actualCost: 105 };
  assert.equal((await admin.request(ads, repair)).campaign.admin.actualCost, 105);
  await admin.request(ads, repair);
  await admin.request(ads, { ...repair, actualCost: 120, key: randomUUID() }, 409);
  assert.deepEqual((await agency.workspace()).wallet, paid.wallet);
  console.log("프리미엄 가격 분리, 기본 차감 잠금, 수동 접수 리포트·재시도, 할증 차익과 정산 원가 보완 검증 통과");
}

const qaRoot = resolve(".data");
await mkdir(qaRoot, { recursive: true });
const dataDir = await mkdtemp(join(await realpath(qaRoot), "workspace-verify-"));
let app;
try {
  app = await startApp(dataDir, true);
  await verifyNativeLogin(app.base);
  await verify(app, dataDir);
  await verifyAgency(app, dataDir);
  await verifyAdOperations(app);
  await app.stop();
  app = await startApp(dataDir, false);
  const configured = client(app.base);
  assert.equal((await configured.workspace(auth(adminEmail, adminPassword))).user.role, "admin");
  assert.doesNotMatch(await configured.request("/login"), /테스트 계정으로 바로 로그인/);
  await configured.workspace({ action: "demo", role: "admin" }, 403);
  const persisted = await configured.workspace(auth(sellerEmail, newPassword));
  assert.ok(persisted.campaigns.some(({ status }) => status === "completed"));
  assert.equal(persisted.checkoutAvailable, false);
  await configured.workspace({ action: "createCharge", method: "card", amount: 10000 }, 503);
  console.log("프로덕션에서 테스트 도구 비활성화, 최고관리자 로그인 및 재시작 후 데이터 보존 검증 통과");
  const scenario = await prepareManualSettlement(app);
  await app.stop();
  app = await startApp(dataDir, false, true);
  await verifyConfirmedSettlement(app, dataDir, scenario);
} catch (error) {
  if (app) console.error(app.logs());
  throw error;
} finally {
  if (app) await app.stop();
  if (dirname(dataDir) === await realpath(qaRoot) && basename(dataDir).startsWith("workspace-verify-")) {
    await rm(dataDir, { recursive: true, maxRetries: 3 });
  }
}
