// Integration tests for reader analytics: the public event endpoint (counted
// once per reader per day, bots dropped, never blocked by the auth
// catch-alls), the paywall events recorded on the server, and the admin-only
// overview behind the editor's Analytics tab.
const { api } = require("../helpers/api.cjs");
const { buildArticle } = require("../helpers/factories.cjs");
const { bearerToken, mockStormGateMe } = require("../helpers/auth.cjs");

const Articles = require("../../models/article.js").default;
const Analytics = require("../../models/analytics.js").default;
const ArticlePasses = require("../../models/articlePass.js").default;
const { recordCheckoutSession } = require("../../controllers/paywall.js");

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

beforeAll(async () => {
  // The dedupe relies on the unique index; build it before the first test.
  await Analytics.init();
});

async function seed(overrides = {}) {
  const base = buildArticle(overrides);
  const doc = await Articles.create({ slug: base.title.toLowerCase().replace(/ /g, "-"), ...base });
  return doc.toObject();
}

const event = (body, { ua = IPHONE, ip = "203.0.113.7" } = {}) =>
  api()
    .post("/api/analytics/event")
    .set("User-Agent", ua)
    .set("Fly-Client-IP", ip)
    .send(body);

const adminAuth = () => {
  mockStormGateMe({ role: 1, email: "admin@example.com" });
  return bearerToken();
};

describe("Analytics: reader events", () => {
  test("anonymous readers can post a view (not blocked by the auth catch-alls)", async () => {
    const a = await seed();
    const res = await event({ articleId: String(a._id), type: "view", referrer: "https://www.google.com/search?q=x" });
    expect(res.status).toBe(204);
    const rows = await Analytics.find({ eventType: "view" }).lean();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ referrer: "google", device: "mobile" });
    expect(rows[0].visitor).toMatch(/^[0-9a-f]{20}$/);
    // The IP is never stored.
    expect(JSON.stringify(rows[0])).not.toContain("203.0.113.7");
    await new Promise((r) => setTimeout(r, 50)); // views counter is fire-and-forget
    expect((await Articles.findById(a._id).lean()).views).toBe(1);
  });

  test("a reader counts once a day per article; another reader counts again", async () => {
    const a = await seed();
    const body = { articleId: String(a._id), type: "view" };
    await event(body);
    await event(body);
    await event(body, { ip: "198.51.100.9", ua: MAC });
    expect(await Analytics.countDocuments({ eventType: "view" })).toBe(2);
    await new Promise((r) => setTimeout(r, 50)); // views counter is fire-and-forget
    expect((await Articles.findById(a._id).lean()).views).toBe(2);
  });

  test("the old /analytics/view path still counts", async () => {
    const a = await seed();
    const res = await api()
      .post("/api/analytics/view")
      .set("User-Agent", MAC)
      .send({ articleId: String(a._id) });
    expect(res.status).toBe(204);
    expect(await Analytics.countDocuments({ eventType: "view" })).toBe(1);
  });

  test("bots, drafts and unknown articles are dropped quietly (published flag not required)", async () => {
    const live = await seed();
    const draft = await seed({ draft: true });
    await event({ articleId: String(live._id), type: "view" }, { ua: "Googlebot/2.1 (+http://www.google.com/bot.html)" });
    await event({ articleId: String(draft._id), type: "view" });
    const res = await event({ articleId: "64b000000000000000000000", type: "view" });
    expect(res.status).toBe(204);
    expect(await Analytics.countDocuments()).toBe(0);
  });

  test("read depth counts each milestone once and rejects odd values", async () => {
    const a = await seed();
    const id = String(a._id);
    await event({ articleId: id, type: "read", depth: 25 });
    await event({ articleId: id, type: "read", depth: 25 });
    await event({ articleId: id, type: "read", depth: 100 });
    expect((await event({ articleId: id, type: "read", depth: 33 })).status).toBe(400);
    expect((await event({ articleId: id, type: "purchase" })).status).toBe(400);
    const depths = (await Analytics.find({ eventType: "read" }).lean()).map((r) => r.value).sort();
    expect(depths).toEqual([100, 25]);
  });

  test("a reader moving between pages is labelled internal, own-site referrers as direct", async () => {
    const a = await seed();
    await event({ articleId: String(a._id), type: "view", referrer: "internal" });
    await event({ articleId: String(a._id), type: "view", referrer: "https://hoseacodes.com/blog" }, { ip: "198.51.100.2" });
    const refs = (await Analytics.find().lean()).map((r) => r.referrer).sort();
    expect(refs).toEqual(["Direct", "Internal"]);
  });
});

describe("Analytics: removed placeholder endpoints", () => {
  test.each([
    ["post", "/api/analytics/engagement"],
    ["get", "/api/analytics/performance"],
    ["get", "/api/analytics/export"],
    ["get", "/api/analytics/realtime"],
  ])("%s %s is gone for admins too", async (method, path) => {
    const res = await api()[method](path).set("Authorization", adminAuth()).send({});
    expect(res.status).toBe(404);
  });
});

describe("Analytics: paywall events", () => {
  test("a pass link open and a subscriber link request are recorded", async () => {
    const a = await seed({ access: "members", markdown: "one\n\ntwo\n\nthree\n\nfour" });
    await ArticlePasses.create({ token: "pass-abc", article: a._id, expiresAt: new Date(Date.now() + 86400000) });
    await api().get(`/api/articles/${a._id}?pass=pass-abc`).set("User-Agent", IPHONE);
    await api()
      .post("/api/paywall/subscriber-access")
      .set("User-Agent", IPHONE)
      .send({ email: "reader@example.com", next: `/blog/${a.slug}`, articleId: String(a._id) });
    await new Promise((r) => setTimeout(r, 50));
    const types = (await Analytics.find().lean()).map((r) => r.eventType).sort();
    expect(types).toEqual(["pass_open", "signup_request"]);
  });

  test("a purchase is recorded once even when the webhook and the claim both land", async () => {
    const a = await seed({ access: "members", price: 300 });
    const session = {
      id: "cs_test_dup",
      payment_status: "paid",
      amount_total: 300,
      currency: "usd",
      customer_details: { email: "buyer@example.com" },
      metadata: { kind: "article", articleId: String(a._id) },
    };
    await recordCheckoutSession(session);
    await recordCheckoutSession(session);
    await new Promise((r) => setTimeout(r, 50));
    const rows = await Analytics.find({ eventType: "purchase" }).lean();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ value: 300, meta: { plan: "article" } });
  });
});

describe("Analytics: the editor overview", () => {
  test("is admin-only", async () => {
    expect((await api().get("/api/analytics/overview")).status).toBe(401);
    mockStormGateMe({ role: 0 });
    const res = await api().get("/api/analytics/overview").set("Authorization", bearerToken());
    expect(res.status).toBe(403);
  });

  test("sums views, depth, sources, devices and the paywall funnel", async () => {
    const a = await seed({ access: "members" });
    const b = await seed();
    const id = String(a._id);
    await event({ articleId: id, type: "view", referrer: "https://t.co/abc" });
    await event({ articleId: id, type: "view" }, { ip: "198.51.100.3", ua: MAC });
    await event({ articleId: String(b._id), type: "view" }, { ip: "198.51.100.4", ua: MAC });
    await event({ articleId: id, type: "read", depth: 100 });
    await event({ articleId: id, type: "paywall_view" });
    await event({ articleId: id, type: "paywall_view" }, { ip: "198.51.100.3", ua: MAC });

    const all = await api().get("/api/analytics/overview?range=7").set("Authorization", adminAuth());
    expect(all.status).toBe(200);
    expect(all.body.totals).toMatchObject({ views: 3, readToEnd: 1, paywallViews: 2, prevViews: 0 });
    expect(all.body.series).toHaveLength(7);
    expect(all.body.series[6].views).toBe(3);
    expect(all.body.topArticles[0]).toMatchObject({ id, views: 2, members: true });
    expect(all.body.referrers).toEqual(expect.arrayContaining([{ source: "x.com", views: 1 }, { source: "Direct", views: 2 }]));
    expect(all.body.devices).toEqual([
      { device: "mobile", views: 1 },
      { device: "tablet", views: 0 },
      { device: "desktop", views: 2 },
    ]);

    const one = await api().get(`/api/analytics/overview?range=30&articleId=${id}`).set("Authorization", adminAuth());
    expect(one.body.totals.views).toBe(2);
    expect(one.body.series).toHaveLength(30);
    expect(one.body.topArticles).toEqual([]);
  });
});
