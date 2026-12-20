import CronJob from "node-cron";
import Articles from "../models/article.js";
import { broadcastArticle } from "../controllers/subscriber.js";
import Logger from "../utils/logger.js";

const logger = new Logger("scheduler");

// Makes scheduled articles live once their time has come: draft off (the
// public site only shows non-drafts), scheduled off. Sends the newsletter if
// the author ticked it and it hasn't gone out yet. Returns how many went live.
export async function publishDueArticles(now = new Date()) {
  const due = await Articles.find({
    scheduled: true,
    scheduledDateTime: { $lte: now },
    archived: { $ne: true },
  })
    .select("_id title")
    .lean();

  let published = 0;
  for (const { _id, title } of due) {
    // Conditional update: two runs can't both publish the same article.
    const article = await Articles.findOneAndUpdate(
      { _id, scheduled: true },
      { $set: { scheduled: false, draft: false, published: true } },
      { new: true }
    );
    if (!article) continue;
    published += 1;
    logger.info(`Scheduled article went live: ${title}`);
    if (article.notifySubscribers && !article.newsletterSentAt) {
      try {
        await broadcastArticle(article);
      } catch (err) {
        logger.error(`Newsletter for scheduled ${article._id} failed: ${err.message}`);
      }
    }
  }
  return published;
}

async function run() {
  try {
    await publishDueArticles();
  } catch (err) {
    logger.error(`Scheduled publish failed: ${err.message}`);
  }
}

// Every 5 minutes, and once shortly after boot: the Fly machine stops when
// idle, so a post due while it slept goes live when it next wakes.
export const initScheduledPostJob = () => {
  CronJob.schedule("*/5 * * * *", run);
  setTimeout(run, 15 * 1000);
};
