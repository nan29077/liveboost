// Loaded only by the isolated integration-test server. Never send this test token upstream.
const originalFetch = globalThis.fetch;
let reads = 0;
globalThis.fetch = async function (input, init) {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (url.hostname !== "ad.buzzvil.com") return originalFetch(input, init);
  if (url.pathname !== "/api/public/adgroups/901/livecommerce_report" || request.method !== "GET" ||
      request.headers.get("authorization") !== "Token local-test-only") {
    return new Response(null, { status: 403 });
  }
  reads++;
  return Response.json({ campaigns: [{ id: 12, impression_count: 80, ...(reads === 1 ? { click_count: 11 } : {}) }] });
};
