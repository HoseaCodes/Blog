// Scheduled posts: the scheduler makes due articles live (draft off, so the
// public site shows them), leaves future ones alone, and sends the newsletter
// once when the author ticked it.
const { buildArticle } = require("../helpers/factories.cjs");
const { api } = require("../helpers/api.cjs");
const Articles = require("../../models/article.js").default;
const { publishDueArticles } = require("../../cron/scheduledPost.js");

async function seed(overrides) {
  const base = buildArticle(overrides);
  return Articles.create({ slug: base.title.toLowerCase().replace(/ /g, "-"), ...base });
}

const HOUR = 60 * 60 * 1000;

describe("Scheduled posts", () => {
  it("publishes due articles only, once", async () => {
    const due = await seed({ draft: true, published: false, scheduled: true, scheduledDateTime: new Date(Date.now() - HOUR) });
    const later = await seed({ draft: true, published: false, scheduled: true, scheduledDateTime: new Date(Date.now() + HOUR) });
    const archived = await seed({ draft: true, archived: true, scheduled: true, scheduledDateTime: new Date(Date.now() - HOUR) });

    expect(await publishDueArticles()).toBe(1);
    expect(await publishDueArticles()).toBe(0);

    const d = await Articles.findById(due._id).lean();
    expect(d).toMatchObject({ draft: false, published: true, scheduled: false });
    const l = await Articles.findById(later._id).lean();
    expect(l).toMatchObject({ draft: true, scheduled: true });
    const a = await Articles.findById(archived._id).lean();
    expect(a).toMatchObject({ draft: true, scheduled: true });

    // Now visible to readers.
    const res = await api().get(`/api/articles/${d.slug}`);
    expect(res.status).toBe(200);
    expect((await api().get(`/api/articles/${l.slug}`)).status).not.toBe(200);
  });

  it("sends the newsletter when ticked, and only then", async () => {
    const withNews = await seed({ draft: true, scheduled: true, notifySubscribers: true, scheduledDateTime: new Date(Date.now() - 60000) });
    const without = await seed({ draft: true, scheduled: true, notifySubscribers: false, scheduledDateTime: new Date(Date.now() - 60000) });

    expect(await publishDueArticles()).toBe(2);
    expect((await Articles.findById(withNews._id).lean()).newsletterSentAt).toBeTruthy();
    expect((await Articles.findById(without._id).lean()).newsletterSentAt).toBeFalsy();
  });
});
