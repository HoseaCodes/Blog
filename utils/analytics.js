import crypto from "crypto";
import mongoose from "mongoose";
import Analytics from "../models/analytics.js";
import Articles from "../models/article.js";
import Logger from "./logger.js";

const logger = new Logger("analytics");

// Privacy-friendly reader counting, the same idea Plausible uses: a visitor
// is a hash of (secret, day, IP, user agent). No cookie is set and the IP is
// never stored. The day is part of the hash, so a reader can't be followed
// across days: "unique readers" means unique per day, summed.

const BOT_RE = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|quora link|whatsapp|telegram|discord|headless|lighthouse|pingdom|uptime|curl|wget|python-requests|axios|node-fetch|go-http/i;

const SITE_HOSTS = new Set(["hoseacodes.com", "localhost"]);

function salt() {
  return (
    process.env.ANALYTICS_SALT ||
    process.env.READER_TOKEN_SECRET ||
    process.env.JWT_SECRET ||
    process.env.ACCESS_TOKEN_SECRET ||
    "hc-analytics"
  );
}

export function utcDay(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function clientIp(req) {
  // Fly puts the real client address in Fly-Client-IP.
  return String(req.get?.("fly-client-ip") || req.ip || "").trim();
}

export function isBot(ua) {
  return !ua || BOT_RE.test(ua);
}

export function deviceOf(ua = "") {
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) return "tablet";
  if (/mobi|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(ua)) return "mobile";
  return "desktop";
}

export function referrerHost(ref) {
  if (!ref) return "Direct";
  // The page sends "internal" when the reader came from another page of
  // this site (the SPA keeps the landing page's document.referrer).
  if (ref === "internal") return "Internal";
  try {
    const host = new URL(String(ref)).hostname.replace(/^www\./, "").toLowerCase();
    if (!host || SITE_HOSTS.has(host)) return "Direct";
    // Fold the common short-link and app hosts into one name.
    if (host === "t.co") return "x.com";
    if (host === "lnkd.in") return "linkedin.com";
    if (/(^|\.)google\./.test(host)) return "google";
    return host.slice(0, 100);
  } catch {
    return "Direct";
  }
}

export function visitorId(req, day = utcDay()) {
  const ua = String(req.get?.("user-agent") || "");
  return crypto
    .createHash("sha256")
    .update(`${salt()}|${day}|${clientIp(req)}|${ua}`)
    .digest("hex")
    .slice(0, 20);
}

const ONCE_PER_DAY = new Set(["view", "read", "paywall_view", "pass_open", "signup_request", "checkout_start"]);

/**
 * Record one reader event. Repeats of a once-a-day event for the same
 * visitor are dropped by the unique dedupeKey. Returns true when a new row
 * was written. Never throws: analytics must not break a reader's request.
 */
export async function recordEvent(req, { articleId, type, value, referrer, plan, dedupeKey } = {}) {
  try {
    if (!mongoose.isValidObjectId(articleId)) return false;
    const ua = String(req?.get?.("user-agent") || "");
    // Server-side events without a request (the Stripe webhook) skip the
    // bot check and visitor hash.
    if (req && isBot(ua)) return false;

    const day = utcDay();
    const visitor = req ? visitorId(req, day) : undefined;
    let key = dedupeKey;
    if (!key && visitor && ONCE_PER_DAY.has(type)) {
      key = `${type}:${articleId}:${visitor}:${day}${type === "read" ? `:${value}` : ""}`;
    }

    await Analytics.create({
      articleId,
      eventType: type,
      visitor,
      day,
      dedupeKey: key,
      value,
      referrer: req ? referrerHost(referrer ?? req.get?.("referer")) : undefined,
      device: req ? deviceOf(ua) : undefined,
      meta: plan ? { plan } : undefined,
    });
    if (type === "view") {
      Articles.updateOne({ _id: articleId }, { $inc: { views: 1 } }).catch((e) =>
        logger.error(`view counter failed: ${e.message}`)
      );
    }
    return true;
  } catch (err) {
    if (err?.code !== 11000) logger.error(`recordEvent ${type} failed: ${err.message}`);
    return false;
  }
}
