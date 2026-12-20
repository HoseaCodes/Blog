import mongoose from 'mongoose';
import Articles from '../models/article.js';
import Analytics from '../models/analytics.js';
import { recordEvent } from '../utils/analytics.js';
import Logger from '../utils/logger.js';
import { PUBLIC_FILTER } from '../utils/publicArticle.js';

const logger = new Logger('analytics');

// Reader events (public) and the editor's Analytics tab (admin). The old
// placeholder endpoints (performance, demographics, export...) were removed:
// nothing called them.

// Public: the article page reports views, read depth and paywall views.
// Kept on its old path too (/analytics/view) so older bundles still count.
const CLIENT_EVENTS = new Set(['view', 'read', 'paywall_view']);
const DEPTHS = new Set([25, 50, 75, 100]);

export async function trackView(req, res) {
  const { articleId, referrer } = req.body || {};
  const type = req.body?.type || 'view';
  const depth = Number(req.body?.depth);
  if (!CLIENT_EVENTS.has(type) || !mongoose.isValidObjectId(articleId)) {
    return res.status(400).json({ msg: 'Bad event' });
  }
  if (type === 'read' && !DEPTHS.has(depth)) return res.status(400).json({ msg: 'Bad depth' });
  try {
    const exists = await Articles.exists({ _id: articleId, ...PUBLIC_FILTER });
    if (exists) {
      await recordEvent(req, {
        articleId,
        type,
        value: type === 'read' ? depth : undefined,
        referrer: typeof referrer === 'string' ? referrer.slice(0, 500) : '',
      });
    }
  } catch (err) {
    logger.error(err);
  }
  // Same answer either way: analytics never blocks or informs the reader.
  return res.status(204).end();
}

// Admin: the editor's Analytics tab. ?range=7|30|90 days, optional
// ?articleId= for one article.
export async function getOverview(req, res) {
  try {
    const days = [7, 30, 90].includes(Number(req.query.range)) ? Number(req.query.range) : 30;
    const { articleId } = req.query;
    if (articleId && !mongoose.isValidObjectId(articleId)) {
      return res.status(400).json({ msg: 'Bad article id' });
    }
    const DAY = 24 * 60 * 60 * 1000;
    const end = new Date();
    const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()) - (days - 1) * DAY);
    const prevStart = new Date(start.getTime() - days * DAY);
    const scope = articleId ? { articleId: new mongoose.Types.ObjectId(articleId) } : {};

    const [facets] = await Analytics.aggregate([
      { $match: { ...scope, timestamp: { $gte: start } } },
      {
        $facet: {
          byType: [
            { $group: { _id: '$eventType', count: { $sum: 1 }, revenue: { $sum: { $cond: [{ $eq: ['$eventType', 'purchase'] }, { $ifNull: ['$value', 0] }, 0] } } } },
          ],
          series: [
            { $match: { eventType: 'view' } },
            { $group: { _id: '$day', views: { $sum: 1 } } },
          ],
          depth: [
            { $match: { eventType: 'read' } },
            { $group: { _id: '$value', count: { $sum: 1 } } },
          ],
          referrers: [
            { $match: { eventType: 'view' } },
            { $group: { _id: { $ifNull: ['$referrer', 'Direct'] }, count: { $sum: 1 } } },
            { $sort: { count: -1 } },
            { $limit: 8 },
          ],
          devices: [
            { $match: { eventType: 'view' } },
            { $group: { _id: { $ifNull: ['$device', 'desktop'] }, count: { $sum: 1 } } },
          ],
          top: [
            { $match: { eventType: 'view' } },
            { $group: { _id: '$articleId', views: { $sum: 1 } } },
            { $sort: { views: -1 } },
            { $limit: 10 },
          ],
          plans: [
            { $match: { eventType: { $in: ['checkout_start', 'purchase'] } } },
            { $group: { _id: { type: '$eventType', plan: { $ifNull: ['$meta.plan', 'article'] } }, count: { $sum: 1 } } },
          ],
        },
      },
    ]);

    const prevViews = await Analytics.countDocuments({
      ...scope, eventType: 'view', timestamp: { $gte: prevStart, $lt: start }
    });

    const count = (t) => facets.byType.find((x) => x._id === t)?.count || 0;
    const views = count('view');
    const perDay = Object.fromEntries(facets.series.map((x) => [x._id, x.views]));
    const series = [];
    for (let t = start.getTime(); t <= end.getTime(); t += DAY) {
      const day = new Date(t).toISOString().slice(0, 10);
      series.push({ day, views: perDay[day] || 0 });
    }
    const depthCount = (d) => facets.depth.find((x) => x._id === d)?.count || 0;

    const titles = await Articles.find({ _id: { $in: facets.top.map((x) => x._id) } })
      .select('title slug access').lean();
    const titleOf = Object.fromEntries(titles.map((a) => [String(a._id), a]));

    res.json({
      range: days,
      articleId: articleId || null,
      totals: {
        views,
        prevViews,
        readToEnd: depthCount(100),
        paywallViews: count('paywall_view'),
        signupRequests: count('signup_request'),
        checkoutStarts: count('checkout_start'),
        purchases: count('purchase'),
        revenue: facets.byType.find((x) => x._id === 'purchase')?.revenue || 0,
        passOpens: count('pass_open'),
      },
      series,
      depth: [25, 50, 75, 100].map((d) => ({ depth: d, readers: depthCount(d) })),
      referrers: facets.referrers.map((x) => ({ source: x._id, views: x.count })),
      devices: ['mobile', 'tablet', 'desktop'].map((d) => ({
        device: d, views: facets.devices.find((x) => x._id === d)?.count || 0
      })),
      plans: facets.plans.map((x) => ({ type: x._id.type, plan: x._id.plan, count: x.count })),
      topArticles: articleId ? [] : facets.top
        .filter((x) => titleOf[String(x._id)])
        .map((x) => ({
          id: String(x._id),
          title: titleOf[String(x._id)].title,
          slug: titleOf[String(x._id)].slug,
          members: titleOf[String(x._id)].access === 'members',
          views: x.views,
        })),
    });
  } catch (err) {
    logger.error(err);
    return res.status(500).json({ msg: 'Analytics unavailable' });
  }
}

