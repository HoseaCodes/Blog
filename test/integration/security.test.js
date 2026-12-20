// Integration tests for the account and comment lockdown: the user list is
// admin only, accounts can only be changed or deleted by their owner or an
// admin (and never their role, status or email through the profile route),
// and comment endpoints can't be used to read emails, impersonate someone or
// overwrite records.
const { api } = require("../helpers/api.cjs");
const { buildArticle } = require("../helpers/factories.cjs");
const { bearerToken, mockStormGateMe } = require("../helpers/auth.cjs");

const Users = require("../../models/user.js").default;
const Articles = require("../../models/article.js").default;
const Comments = require("../../models/comment.js").default;

async function seedUser(overrides = {}) {
  const n = Math.random().toString(36).slice(2, 8);
  return Users.create({
    name: `User ${n}`,
    email: `user-${n}@example.com`,
    password: "x",
    avatar: "a.png",
    role: 0,
    ...overrides,
  });
}

async function seedArticle(overrides = {}) {
  const base = buildArticle(overrides);
  const doc = await Articles.create({ slug: base.title.toLowerCase().replace(/ /g, "-"), ...base });
  return doc.toObject();
}

const nock = require("nock");

// One signed-in identity at a time: Storm-Gate /me mocks persist, so clear the
// previous one before switching user within a test.
const as = ({ role = 0, email = "someone@example.com" } = {}) => {
  nock.cleanAll();
  mockStormGateMe({ role, email });
  return bearerToken();
};

describe("Security: the user list", () => {
  test("is not public", async () => {
    await seedUser();
    const res = await api().get("/api/user/admin/all");
    expect(res.status).toBe(401);
    expect(JSON.stringify(res.body)).not.toContain("@example.com");
  });

  test("is closed to signed-in non-admins and open to admins", async () => {
    await seedUser();
    expect((await api().get("/api/user/admin/all").set("Authorization", as())).status).toBe(403);
    const admin = await api().get("/api/user/admin/all").set("Authorization", as({ role: 1, email: "admin@example.com" }));
    expect(admin.status).toBe(200);
    expect(admin.body.users[0]).not.toHaveProperty("password");
  });
});

describe("Security: changing and deleting accounts", () => {
  test("anonymous requests can't change or delete an account", async () => {
    const victim = await seedUser();
    expect((await api().put(`/api/user/${victim._id}`).send({ role: 1 })).status).toBe(401);
    expect((await api().delete(`/api/user/${victim._id}`)).status).toBe(401);
    const after = await Users.findById(victim._id).lean();
    expect(after).toBeTruthy();
    expect(after.role).toBe(0);
  });

  test("a signed-in user can't change or delete someone else's account", async () => {
    const victim = await seedUser();
    const token = as({ email: "attacker@example.com" });
    expect((await api().put(`/api/user/${victim._id}`).set("Authorization", token).send({ name: "pwned" })).status).toBe(403);
    expect((await api().delete(`/api/user/${victim._id}`).set("Authorization", token)).status).toBe(403);
    const after = await Users.findById(victim._id).lean();
    expect(after.name).toBe(victim.name);
  });

  test("you can edit your own profile but not your role, status or email", async () => {
    const me = await seedUser();
    const res = await api()
      .put(`/api/user/${me._id}`)
      .set("Authorization", as({ email: me.email.toUpperCase() }))
      .send({ name: "New Name", title: "Engineer", role: 1, status: "APPROVED", email: "other@example.com", linkedin: { accessToken: "x" } });
    expect(res.status).toBe(200);
    const after = await Users.findById(me._id).lean();
    expect(after).toMatchObject({ name: "New Name", title: "Engineer", role: 0, email: me.email });
    expect(after.linkedin?.accessToken).toBeUndefined();
  });

  test("saving an article to your reading list still works", async () => {
    const me = await seedUser();
    const res = await api()
      .put(`/api/user/${me._id}`)
      .set("Authorization", as({ email: me.email }))
      .send({ savedArticles: ["abc123"] });
    expect(res.status).toBe(200);
    expect((await Users.findById(me._id).lean()).savedArticles).toContain("abc123");
  });

  test("an admin can edit and delete other accounts; unknown ids are 404", async () => {
    const other = await seedUser();
    const token = as({ role: 1, email: "admin@example.com" });
    expect((await api().put(`/api/user/${other._id}`).set("Authorization", token).send({ title: "Fixed" })).status).toBe(200);
    expect((await api().put("/api/user/not-an-id").set("Authorization", token).send({})).status).toBe(404);
    expect((await api().delete(`/api/user/${other._id}`).set("Authorization", token)).status).toBe(200);
    expect(await Users.findById(other._id)).toBeNull();
  });
});

describe("Security: comments", () => {
  test("reading returns only that article's comments, without emails", async () => {
    const a = await seedArticle();
    const b = await seedArticle();
    await Comments.create({ name: "A", email: "a@example.com", comment: "on a", postId: String(a._id), blog: a._id, date: "x" });
    await Comments.create({ name: "B", email: "b@example.com", comment: "on b", postId: String(b._id), blog: b._id, date: "x" });
    const res = await api().get(`/api/articles/${a._id}/comments`);
    expect(res.status).toBe(200);
    expect(res.body.comments.map((c) => c.comment)).toEqual(["on a"]);
    expect(JSON.stringify(res.body)).not.toContain("@example.com");
    // By slug too.
    const bySlug = await api().get(`/api/articles/${a.slug}/comments`);
    expect(bySlug.body.comments).toHaveLength(1);
  });

  test("an admin sees commenters' emails", async () => {
    const a = await seedArticle();
    await Comments.create({ name: "A", email: "a@example.com", comment: "hi", postId: String(a._id), blog: a._id, date: "x" });
    const res = await api().get(`/api/articles/${a._id}/comments`).set("Authorization", as({ role: 1, email: "admin@example.com" }));
    expect(res.body.comments[0].email).toBe("a@example.com");
  });

  test("anonymous comments can't choose a name or email", async () => {
    const a = await seedArticle();
    const res = await api()
      .post(`/api/articles/${a._id}/comments`)
      .send({ comment: "  Nice post  ", name: "Dominique Hosea", email: "owner@example.com" });
    expect(res.status).toBe(200);
    const saved = await Comments.findOne({ blog: a._id }).lean();
    expect(saved).toMatchObject({ name: "Anonymous", email: "anonymous", comment: "Nice post" });
    expect(saved.date).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  test("a signed-in comment uses the account, not the body", async () => {
    const a = await seedArticle();
    await api()
      .post(`/api/articles/${a._id}/comments`)
      .set("Authorization", as({ email: "reader@example.com" }))
      .send({ comment: "hello", email: "fake@example.com" })
      .expect(200);
    expect((await Comments.findOne({ blog: a._id }).lean()).email).toBe("reader@example.com");
  });

  test("empty, oversized, and orphan comments are rejected", async () => {
    const a = await seedArticle();
    const draft = await seedArticle({ draft: true });
    expect((await api().post(`/api/articles/${a._id}/comments`).send({ comment: "   " })).status).toBe(400);
    expect((await api().post(`/api/articles/${a._id}/comments`).send({ comment: "x".repeat(2001) })).status).toBe(400);
    expect((await api().post(`/api/articles/${draft._id}/comments`).send({ comment: "hi" })).status).toBe(404);
    expect((await api().post("/api/articles/64b000000000000000000000/comments").send({ comment: "hi" })).status).toBe(404);
    expect(await Comments.countDocuments()).toBe(0);
  });

  test("overwriting a comment record is admin only", async () => {
    const a = await seedArticle();
    expect((await api().put(`/api/articles/${a._id}/comments`).send({ comment: "x" })).status).toBe(401);
    expect((await api().put(`/api/articles/${a._id}/comments`).set("Authorization", as()).send({ comment: "x" })).status).toBe(403);
    expect((await api().put(`/api/articles/${a._id}/comments`).set("Authorization", as({ role: 1 })).send({ comment: "x" })).status).toBe(200);
  });

  test("a reader can no longer overwrite an article's comment list", async () => {
    const a = await seedArticle();
    const res = await api()
      .put(`/api/articles/${a._id}`)
      .set("Authorization", as())
      .send({ comments: [{ text: "injected" }] });
    expect(res.status).toBe(200);
    const after = await Articles.findById(a._id).lean();
    expect(JSON.stringify(after.comments || [])).not.toContain("injected");
  });
});

describe("Security: admin-only tools", () => {
  const adminOnly = [
    ["post", "/api/ai/generate"],
    ["post", "/api/seo/analyze"],
    ["get", "/api/collaboration/reviews"],
    ["get", "/api/media/library"],
    ["get", "/api/media/search?query=x"],
    ["get", "/api/analytics/performance"],
    ["get", "/api/blog/drafts"],
    ["post", "/api/allImages"],
    ["post", "/api/upload"],
    ["post", "/api/destory"],
    ["post", "/api/projects"],
  ];

  test.each(adminOnly)("%s %s: 401 signed out, 403 for a signed-in non-admin", async (method, path) => {
    expect((await api()[method](path).send({})).status).toBe(401);
    expect((await api()[method](path).set("Authorization", as()).send({})).status).toBe(403);
  });

  test("an admin gets past the gate (empty AI request is a 400, not 401/403)", async () => {
    const res = await api().post("/api/ai/generate").set("Authorization", as({ role: 1 })).send({});
    expect(res.status).toBe(400);
  });

  test("editing and deleting projects is admin only; reading stays public", async () => {
    const id = "64b000000000000000000000";
    expect((await api().put(`/api/projects/${id}`).set("Authorization", as()).send({ title: "x" })).status).toBe(403);
    expect((await api().delete(`/api/projects/${id}`).set("Authorization", as())).status).toBe(403);
    expect((await api().get("/api/projects")).status).toBe(200);
  });
});

describe("Security: routes that were wrongly blocked or open", () => {
  test("public point packs and the PayPal config load without signing in", async () => {
    expect((await api().get("/api/points/packs")).status).toBe(200);
    expect((await api().get("/api/ai-art/paypal-config")).status).toBe(200);
  });

  test("the old unverified shop checkout is closed", async () => {
    const res = await api().post("/api/payment").set("Authorization", as()).send({ paymentID: "PAY-FAKE" });
    expect(res.status).toBe(410);
  });

  test("unknown /api paths are a JSON 404", async () => {
    const res = await api().get("/api/does-not-exist");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ msg: "Not found" });
  });

  test("AI art previews are limited per user per day", async () => {
    const token = as({ email: "artist@example.com" });
    const tries = [];
    for (let i = 0; i < 6; i++) {
      tries.push((await api().post("/api/ai-art/preview").set("Authorization", token).send({ provider: "nope" })).status);
    }
    expect(tries.slice(0, 5)).toEqual([400, 400, 400, 400, 400]);
    expect(tries[5]).toBe(429);
  });
});

describe("Own profile: /api/user/me", () => {
  test("needs sign-in", async () => {
    expect((await api().get("/api/user/me")).status).toBe(401);
    expect((await api().put("/api/user/me").send({ name: "X" })).status).toBe(401);
  });

  test("reads and saves only your own profile, only the profile fields", async () => {
    const mine = await seedUser({ name: "Mine", email: "me@example.com" });
    const other = await seedUser({ name: "Other" });

    const token = as({ email: "me@example.com" });
    const got = await api().get("/api/user/me").set("Authorization", token);
    expect(got.status).toBe(200);
    expect(got.body.profile.name).toBe("Mine");
    expect(got.body.profile.password).toBeUndefined();

    const res = await api().put("/api/user/me").set("Authorization", token).send({
      name: "  New Name ",
      title: "Engineer",
      skills: ["React", " Node ", ""],
      websites: "a.com, b.com",
      role: 1,
      email: "evil@example.com",
      status: "APPROVED",
      password: "hijack",
    });
    expect(res.status).toBe(200);
    expect(res.body.profile).toMatchObject({ name: "New Name", title: "Engineer", skills: ["React", "Node"], websites: ["a.com", "b.com"] });

    const after = await Users.findById(mine._id).lean();
    expect(after).toMatchObject({ name: "New Name", role: 0, email: "me@example.com", password: "x" });
    expect((await Users.findById(other._id).lean()).name).toBe("Other");
  });

  test("rejects an empty name; a first sign-in already has a profile", async () => {
    await seedUser({ email: "named@example.com" });
    let token = as({ email: "named@example.com" });
    expect((await api().put("/api/user/me").set("Authorization", token).send({ name: "  " })).status).toBe(400);

    token = as({ email: "nobody@example.com" });
    const fresh = await api().get("/api/user/me").set("Authorization", token);
    expect(fresh.status).toBe(200);
    expect(fresh.body.profile.email).toBe("nobody@example.com");
  });
});
