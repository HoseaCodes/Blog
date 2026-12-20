// Integration tests for members articles: the server-side gate, pass links,
// free access for newsletter subscribers, Stripe purchases and memberships,
// and the admin-only guards that keep the full text from leaking.
//
// Stripe is a real SDK instance (so webhook signatures are verified for real)
// with its network calls stubbed; nothing reaches api.stripe.com.
const Stripe = require("stripe");
const { api } = require("../helpers/api.cjs");
const { buildArticle } = require("../helpers/factories.cjs");
const { bearerToken, mockStormGateMe } = require("../helpers/auth.cjs");

const Articles = require("../../models/article.js").default;
const ArticlePasses = require("../../models/articlePass.js").default;
const ArticleUnlocks = require("../../models/articleUnlock.js").default;
const Memberships = require("../../models/membership.js").default;
const Subscribers = require("../../models/subscriber.js").default;
const { signLoginToken, buildPreview } = require("../../utils/paywall.js");
const { __setStripeForTests } = require("../../utils/stripe.js");

const SECRET_LINE = "The secret middleware lives here.";
const MARKDOWN = [
  "Every API request carries an identifier and that identifier is trusted too much by most servers today.",
  "It tops the OWASP list because it hides in plain sight and the tests still pass.",
  "## Pattern 1: the trusted path param",
  "Loading by id without checking the owner is the classic version of this bug in practice.",
  "## Pattern 2: ids in the body",
  "```js\nconst x = 1;\n\n// still inside the fence\n```",
  "## The fix",
  SECRET_LINE,
].join("\n\n");

async function seedArticle(overrides = {}) {
  const base = buildArticle({ markdown: MARKDOWN, access: "members", previewPercent: 20, price: 300, ...overrides });
  const doc = await Articles.create({ slug: base.title.toLowerCase().replace(/ /g, "-"), ...base });
  return doc.toObject();
}

const adminAuth = () => {
  mockStormGateMe({ role: 1, email: "admin@example.com" });
  return bearerToken();
};

const readerCookie = (res) =>
  (res.headers["set-cookie"] || []).find((c) => c.startsWith("hc_reader="));

let stripe;
beforeEach(() => {
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_secret";
  stripe = new Stripe("sk_test_dummy");
  stripe.checkout.sessions.create = jest.fn(async () => ({ id: "cs_test_1", url: "https://checkout.stripe.test/s/1" }));
  stripe.checkout.sessions.retrieve = jest.fn();
  stripe.subscriptions.retrieve = jest.fn();
  stripe.prices.retrieve = jest.fn(async () => ({ unit_amount: 500, currency: "usd", recurring: { interval: "month" } }));
  __setStripeForTests(stripe);
});
afterAll(() => __setStripeForTests(null));

describe("Paywall: preview", () => {
  test("cuts at a block boundary, never inside a code fence, and lists locked headings", () => {
    const { preview, lockedSections } = buildPreview(MARKDOWN, 20);
    expect(preview).toContain("Every API request");
    expect(preview).not.toContain(SECRET_LINE);
    expect(lockedSections).toEqual(expect.arrayContaining(["The fix"]));
    const fences = (preview.match(/```/g) || []).length;
    expect(fences % 2).toBe(0);
  });

  test("a one-paragraph article still locks part of it", () => {
    const { preview } = buildPreview("one two three four five six seven eight nine ten", 30);
    expect(preview).toBe("one two three…");
  });
});

describe("Paywall: who gets the full text", () => {
  test("the public list carries only the preview of a members article", async () => {
    const a = await seedArticle();
    const res = await api().get("/api/articles");
    const item = res.body.articles.find((x) => x._id === String(a._id));
    expect(item.locked).toBe(true);
    expect(item.markdown).not.toContain(SECRET_LINE);
    expect(item.sanitizedHtml).toBeUndefined();
  });

  test("an anonymous reader gets the preview and the locked section titles", async () => {
    const a = await seedArticle();
    const res = await api().get(`/api/articles/${a._id}`);
    expect(res.status).toBe(200);
    expect(res.body.article.locked).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain(SECRET_LINE);
    expect(res.body.article.lockedSections).toContain("The fix");
    expect(res.body.article.wordCount).toBeGreaterThan(40);
  });

  test("free articles are untouched", async () => {
    const a = await seedArticle({ access: "free" });
    const res = await api().get(`/api/articles/${a._id}`);
    expect(res.body.article.markdown).toContain(SECRET_LINE);
    expect(res.body.article.locked).toBeUndefined();
  });

  test("the admin always gets the full text", async () => {
    const a = await seedArticle();
    const res = await api().get(`/api/articles/${a._id}`).set("Authorization", adminAuth());
    expect(res.body.article.markdown).toContain(SECRET_LINE);
    expect(res.body.article.accessVia).toBe("admin");
  });
});

describe("Paywall: pass links", () => {
  test("admin creates a 30-day pass; anyone holding it reads in full until it expires", async () => {
    const a = await seedArticle();
    const created = await api()
      .post("/api/paywall/passes")
      .set("Authorization", adminAuth())
      .send({ articleId: String(a._id), label: "LinkedIn post" });
    expect(created.status).toBe(201);
    const days = (new Date(created.body.pass.expiresAt) - Date.now()) / 86400000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThan(30.1);
    const token = new URL(created.body.pass.url).searchParams.get("pass");

    const viaQuery = await api().get(`/api/articles/${a._id}?pass=${token}`);
    expect(viaQuery.body.article.markdown).toContain(SECRET_LINE);
    expect(viaQuery.body.article.accessVia).toBe("pass");
    expect(new Date(viaQuery.body.article.passExpiresAt).toISOString()).toBe(created.body.pass.expiresAt);

    const viaHeader = await api().get(`/api/articles/${a.slug}`).set("X-Article-Pass", token);
    expect(viaHeader.body.article.markdown).toContain(SECRET_LINE);

    // opens are counted
    await new Promise((r) => setTimeout(r, 50));
    expect((await ArticlePasses.findOne({ token })).opens).toBe(2);
  });

  test("expired, revoked and other-article passes don't unlock, and say why", async () => {
    const a = await seedArticle();
    const other = await seedArticle();
    const mk = (extra) =>
      ArticlePasses.create({ token: `t-${Math.random()}`, article: a._id, expiresAt: new Date(Date.now() + 86400000), ...extra });
    const expired = await mk({ expiresAt: new Date(Date.now() - 1000) });
    const revoked = await mk({ revokedAt: new Date() });
    const valid = await mk({});

    const r1 = await api().get(`/api/articles/${a._id}?pass=${expired.token}`);
    expect(r1.body.article.locked).toBe(true);
    expect(r1.body.article.passStatus).toBe("expired");
    const r2 = await api().get(`/api/articles/${a._id}?pass=${revoked.token}`);
    expect(r2.body.article.passStatus).toBe("revoked");
    const r3 = await api().get(`/api/articles/${other._id}?pass=${valid.token}`);
    expect(r3.body.article.locked).toBe(true);
    expect(r3.body.article.passStatus).toBe("invalid");
  });

  test("revoke and extend", async () => {
    const a = await seedArticle();
    const auth = adminAuth();
    const { body } = await api().post("/api/paywall/passes").set("Authorization", auth).send({ articleId: String(a._id), days: 1 });
    const id = body.pass._id;
    const token = new URL(body.pass.url).searchParams.get("pass");

    await api().post(`/api/paywall/passes/${id}/revoke`).set("Authorization", auth).expect(200);
    expect((await api().get(`/api/articles/${a._id}?pass=${token}`)).body.article.locked).toBe(true);

    const ext = await api().post(`/api/paywall/passes/${id}/extend`).set("Authorization", auth).send({ days: 30 });
    expect(ext.body.pass.revokedAt).toBeNull();
    expect((new Date(ext.body.pass.expiresAt) - Date.now()) / 86400000).toBeGreaterThan(30.9);
    expect((await api().get(`/api/articles/${a._id}?pass=${token}`)).body.article.locked).toBe(false);

    const list = await api().get(`/api/paywall/passes/${a._id}`).set("Authorization", auth);
    expect(list.body.passes).toHaveLength(1);
  });

  test("a malformed id or missing article answers 404 instead of hanging", async () => {
    const auth = adminAuth();
    await api().get("/api/paywall/passes/not-an-id").set("Authorization", auth).timeout(3000).expect(404);
    await api().post("/api/paywall/passes").set("Authorization", auth).send({ articleId: "nope" }).timeout(3000).expect(404);
    await api().post("/api/paywall/passes/nope/revoke").set("Authorization", auth).timeout(3000).expect(404);
    await api().post("/api/paywall/passes/nope/extend").set("Authorization", auth).send({ days: 3 }).timeout(3000).expect(404);
    await api().post("/api/paywall/passes/64b000000000000000000000/extend").set("Authorization", auth).timeout(3000).expect(404);
  });

  test("readers can't create or list passes", async () => {
    const a = await seedArticle();
    mockStormGateMe({ role: 0 });
    const tok = bearerToken();
    await api().post("/api/paywall/passes").set("Authorization", tok).send({ articleId: String(a._id) }).expect(403);
    await api().get(`/api/paywall/passes/${a._id}`).set("Authorization", tok).expect(403);
    await api().post("/api/paywall/passes").send({ articleId: String(a._id) }).expect(401);
  });
});

describe("Paywall: newsletter subscribers read free", () => {
  test("confirming a subscription signs the browser in and unlocks members articles", async () => {
    const a = await seedArticle();
    await Subscribers.create({ email: "new@example.com", verifyToken: "vt1", verifyTokenExpiresAt: new Date(Date.now() + 60000), unsubscribeToken: "u1" });
    const v = await api().get("/api/subscribers/verify/vt1");
    expect(v.status).toBe(200);
    const cookie = readerCookie(v);
    expect(cookie).toMatch(/HttpOnly/i);

    const res = await api().get(`/api/articles/${a._id}`).set("Cookie", cookie);
    expect(res.body.article.markdown).toContain(SECRET_LINE);
    expect(res.body.article.accessVia).toBe("subscriber");

    const me = await api().get("/api/paywall/me").set("Cookie", cookie);
    expect(me.body).toMatchObject({ email: "new@example.com", subscriber: true });
  });

  test("an existing subscriber on a new device gets a sign-in link that unlocks", async () => {
    const a = await seedArticle();
    await Subscribers.create({ email: "old@example.com", verified: true, unsubscribeToken: "u2" });
    const ask = await api().post("/api/paywall/subscriber-access").send({ email: "Old@Example.com", next: `/blog/${a.slug}` });
    expect(ask.status).toBe(200);
    expect(readerCookie(ask)).toBeUndefined();

    const claim = await api().post("/api/paywall/reader/claim").send({ token: signLoginToken("old@example.com") });
    expect(claim.status).toBe(200);
    const res = await api().get(`/api/articles/${a._id}`).set("Cookie", readerCookie(claim));
    expect(res.body.article.locked).toBe(false);
  });

  test("a new email is subscribed (unconfirmed) and gets the same generic answer", async () => {
    const ask = await api().post("/api/paywall/subscriber-access").send({ email: "fresh@example.com" });
    expect(ask.body.msg).toMatch(/inbox/);
    const sub = await Subscribers.findOne({ email: "fresh@example.com" });
    expect(sub.verified).toBe(false);
    expect(sub.source).toBe("paywall");
  });

  test("a sign-in link for someone who isn't a confirmed subscriber is refused", async () => {
    await Subscribers.create({ email: "pending@example.com", verified: false, unsubscribeToken: "u3" });
    await api().post("/api/paywall/reader/claim").send({ token: signLoginToken("pending@example.com") }).expect(403);
    await api().post("/api/paywall/reader/claim").send({ token: "garbage" }).expect(410);
  });

  test("unsubscribing ends free access", async () => {
    const a = await seedArticle();
    await Subscribers.create({ email: "bye@example.com", verified: true, unsubscribeToken: "ub" });
    const claim = await api().post("/api/paywall/reader/claim").send({ token: signLoginToken("bye@example.com") });
    await api().get("/api/subscribers/unsubscribe/ub").expect(200);
    const res = await api().get(`/api/articles/${a._id}`).set("Cookie", readerCookie(claim));
    expect(res.body.article.locked).toBe(true);
  });

  test("a forged reader cookie is ignored", async () => {
    const a = await seedArticle();
    const res = await api().get(`/api/articles/${a._id}`).set("Cookie", "hc_reader=eyJhbGciOiJIUzI1NiJ9.eyJlbWFpbCI6InhAeC5jb20ifQ.bad");
    expect(res.body.article.locked).toBe(true);
  });
});

describe("Paywall: Stripe", () => {
  test("config reports what's on offer", async () => {
    process.env.STRIPE_MEMBERSHIP_PRICE_ID = "price_m";
    const res = await api().get("/api/paywall/config");
    expect(res.body).toEqual({ payments: true, membership: { amount: 500, currency: "usd", interval: "month" } });
    delete process.env.STRIPE_MEMBERSHIP_PRICE_ID;
  });

  test("buying one article: checkout, claim, and the purchase unlocks only that article", async () => {
    const a = await seedArticle();
    const other = await seedArticle();
    const co = await api().post("/api/paywall/checkout").send({ articleId: String(a._id), plan: "article" });
    expect(co.body.url).toBe("https://checkout.stripe.test/s/1");
    const params = stripe.checkout.sessions.create.mock.calls[0][0];
    expect(params.mode).toBe("payment");
    expect(params.line_items[0].price_data.unit_amount).toBe(300);
    expect(params.metadata).toEqual({ kind: "article", articleId: String(a._id) });
    expect(params.success_url).toContain(`/blog/${a.slug}?checkout={CHECKOUT_SESSION_ID}`);

    stripe.checkout.sessions.retrieve.mockResolvedValue({
      id: "cs_test_paid", status: "complete", payment_status: "paid", amount_total: 300, currency: "usd",
      customer_details: { email: "Buyer@Example.com" }, metadata: { kind: "article", articleId: String(a._id) },
    });
    const claim = await api().post("/api/paywall/checkout/claim").send({ sessionId: "cs_test_paid" });
    expect(claim.status).toBe(200);
    await api().post("/api/paywall/checkout/claim").send({ sessionId: "cs_test_paid" }).expect(200);
    expect(await ArticleUnlocks.countDocuments({ email: "buyer@example.com" })).toBe(1);

    const cookie = readerCookie(claim);
    expect((await api().get(`/api/articles/${a._id}`).set("Cookie", cookie)).body.article.accessVia).toBe("purchase");
    expect((await api().get(`/api/articles/${other._id}`).set("Cookie", cookie)).body.article.locked).toBe(true);
  });

  test("an unpaid or unfinished session unlocks nothing", async () => {
    const a = await seedArticle();
    stripe.checkout.sessions.retrieve.mockResolvedValue({
      id: "cs_test_open", status: "open", payment_status: "unpaid",
      customer_details: { email: "x@example.com" }, metadata: { kind: "article", articleId: String(a._id) },
    });
    const claim = await api().post("/api/paywall/checkout/claim").send({ sessionId: "cs_test_open" });
    expect(claim.status).toBe(402);
    expect(readerCookie(claim)).toBeUndefined();
    await api().post("/api/paywall/checkout/claim").send({ sessionId: "../etc" }).expect(400);
  });

  test("free articles and price 0 can't be bought on their own", async () => {
    const free = await seedArticle({ access: "free" });
    const zero = await seedArticle({ price: 0 });
    await api().post("/api/paywall/checkout").send({ articleId: String(free._id) }).expect(400);
    await api().post("/api/paywall/checkout").send({ articleId: String(zero._id) }).expect(400);
  });

  test("membership unlocks every members article; the webhook ends it on cancel", async () => {
    process.env.STRIPE_MEMBERSHIP_PRICE_ID = "price_m";
    const a = await seedArticle();
    const b = await seedArticle();
    const co = await api().post("/api/paywall/checkout").send({ articleId: String(a._id), plan: "membership" });
    expect(co.status).toBe(200);
    expect(stripe.checkout.sessions.create.mock.calls[0][0]).toMatchObject({ mode: "subscription", line_items: [{ price: "price_m", quantity: 1 }] });

    const periodEnd = Math.floor(Date.now() / 1000) + 30 * 86400;
    stripe.checkout.sessions.retrieve.mockResolvedValue({
      id: "cs_test_sub", status: "complete", payment_status: "paid", customer: "cus_1",
      customer_details: { email: "member@example.com" }, metadata: { kind: "membership" },
      subscription: { id: "sub_1", status: "active", items: { data: [{ current_period_end: periodEnd }] } },
    });
    const claim = await api().post("/api/paywall/checkout/claim").send({ sessionId: "cs_test_sub" });
    const cookie = readerCookie(claim);
    expect((await api().get(`/api/articles/${b._id}`).set("Cookie", cookie)).body.article.accessVia).toBe("member");

    const payload = JSON.stringify({
      id: "evt_1", object: "event", type: "customer.subscription.deleted",
      data: { object: { id: "sub_1", status: "canceled", items: { data: [{ current_period_end: periodEnd }] } } },
    });
    const sig = stripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_test_secret" });
    await api().post("/api/stripe/webhook").set("Content-Type", "application/json").set("Stripe-Signature", sig).send(payload).expect(200);
    expect((await Memberships.findOne({ email: "member@example.com" })).status).toBe("canceled");
    expect((await api().get(`/api/articles/${b._id}`).set("Cookie", cookie)).body.article.locked).toBe(true);
    delete process.env.STRIPE_MEMBERSHIP_PRICE_ID;
  });

  test("the webhook records a purchase on its own, and rejects bad signatures", async () => {
    const a = await seedArticle();
    const payload = JSON.stringify({
      id: "evt_2", object: "event", type: "checkout.session.completed",
      data: { object: { id: "cs_test_hook", status: "complete", payment_status: "paid", amount_total: 300, currency: "usd",
        customer_details: { email: "hook@example.com" }, metadata: { kind: "article", articleId: String(a._id) } } },
    });
    await api().post("/api/stripe/webhook").set("Content-Type", "application/json").set("Stripe-Signature", "t=1,v1=bad").send(payload).expect(400);
    expect(await ArticleUnlocks.countDocuments()).toBe(0);

    const sig = stripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_test_secret" });
    await api().post("/api/stripe/webhook").set("Content-Type", "application/json").set("Stripe-Signature", sig).send(payload).expect(200);
    expect(await ArticleUnlocks.countDocuments({ email: "hook@example.com" })).toBe(1);
  });

  test("with Stripe not configured, checkout says so instead of failing", async () => {
    __setStripeForTests(null);
    const key = process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_SECRET_KEY;
    const a = await seedArticle();
    await api().post("/api/paywall/checkout").send({ articleId: String(a._id) }).expect(503);
    expect((await api().get("/api/paywall/config")).body).toEqual({ payments: false, membership: null });
    if (key) process.env.STRIPE_SECRET_KEY = key;
  });
});

describe("Paywall: the full text can't leak through admin endpoints", () => {
  test("a signed-in reader can't read the admin list, drafts or a single admin article", async () => {
    const a = await seedArticle();
    mockStormGateMe({ role: 0 });
    const tok = bearerToken();
    await api().get("/api/admin/articles").set("Authorization", tok).expect(403);
    await api().get(`/api/admin/articles/${a._id}`).set("Authorization", tok).expect(403);
    await api().get("/api/blog/drafts").set("Authorization", tok).expect(403);
    await api().get(`/api/blog/versions/${a._id}`).set("Authorization", tok).expect(403);
  });

  test("the admin check is scoped to /blog: other signed-in endpoints still work for readers", async () => {
    mockStormGateMe({ role: 0 });
    const res = await api().get("/api/tts/quota").set("Authorization", bearerToken());
    expect(res.status).not.toBe(403);
  });

  test("a reader can't edit an article or make it free, but the comment sync still works", async () => {
    const a = await seedArticle();
    mockStormGateMe({ role: 0 });
    const tok = bearerToken();
    await api().put(`/api/articles/${a._id}`).set("Authorization", tok).send({ access: "free" }).expect(403);
    await api().put(`/api/articles/${a._id}`).set("Authorization", tok).send({ markdown: "pwned" }).expect(403);
    await api().delete(`/api/articles/${a._id}`).set("Authorization", tok).expect(403);
    const doc = await Articles.findById(a._id);
    expect(doc.access).toBe("members");
    expect(doc.markdown).toContain(SECRET_LINE);

    await api().put(`/api/articles/${a._id}`).set("Authorization", tok).send({ comments: [] }).expect(200);
  });

  test("the admin saves access settings, clamped to safe values", async () => {
    const a = await seedArticle({ access: "free" });
    await api().put(`/api/articles/${a._id}`).set("Authorization", adminAuth())
      .send({ access: "members", previewPercent: 95, price: 450.4 }).expect(200);
    const doc = await Articles.findById(a._id);
    expect(doc.access).toBe("members");
    expect(doc.previewPercent).toBe(80);
    expect(doc.price).toBe(450);
  });
});
