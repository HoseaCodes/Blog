import jwt from "jsonwebtoken";
import ArticlePasses from "../models/articlePass.js";
import ArticleUnlocks from "../models/articleUnlock.js";
import Memberships from "../models/membership.js";
import Subscribers from "../models/subscriber.js";
import Logger from "./logger.js";
import { recordEvent } from "./analytics.js";

const logger = new Logger("paywall");

// Members articles: the server decides who gets the full text. Readers without
// access receive only the free preview, so the rest never reaches the browser
// (CSS-hiding would leave it in the page source for anyone to copy).

export const READER_COOKIE = "hc_reader";
const READER_AUD = "hc-reader";
const LOGIN_AUD = "hc-reader-login";
const READER_TTL_S = 180 * 24 * 60 * 60; // 180 days
const LOGIN_TTL_S = 60 * 60; // 1 hour
export const DEFAULT_PASS_DAYS = 30;
const ACTIVE_MEMBER_STATUSES = new Set(["active", "trialing", "past_due"]);

function secret() {
  const s =
    process.env.READER_TOKEN_SECRET ||
    process.env.JWT_SECRET ||
    process.env.ACCESS_TOKEN_SECRET;
  if (!s) throw new Error("No reader token secret configured");
  return s;
}

export function isAdminUser(user) {
  return !!user && (user.role === 1 || user.role === "admin");
}

export function normalizeEmail(email) {
  return String(email || "").toLowerCase().trim();
}

// ---------------------------------------------------------------------------
// Reader identity: an httpOnly cookie holding a signed email. Set after a
// subscriber clicks their sign-in link, confirms their subscription, or
// completes a Stripe checkout. No password, no account.
// ---------------------------------------------------------------------------
export function signReaderToken(email) {
  return jwt.sign({ email: normalizeEmail(email) }, secret(), {
    audience: READER_AUD,
    expiresIn: READER_TTL_S,
  });
}

export function signLoginToken(email) {
  return jwt.sign({ email: normalizeEmail(email) }, secret(), {
    audience: LOGIN_AUD,
    expiresIn: LOGIN_TTL_S,
  });
}

export function verifyLoginToken(token) {
  try {
    return normalizeEmail(jwt.verify(String(token || ""), secret(), { audience: LOGIN_AUD }).email);
  } catch {
    return null;
  }
}

export function setReaderCookie(res, email) {
  res.cookie(READER_COOKIE, signReaderToken(email), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: READER_TTL_S * 1000,
    path: "/",
  });
}

export function clearReaderCookie(res) {
  res.clearCookie(READER_COOKIE, { path: "/" });
}

export function readerEmailFromCookie(req) {
  const token = req.cookies?.[READER_COOKIE];
  if (!token) return null;
  try {
    return normalizeEmail(jwt.verify(token, secret(), { audience: READER_AUD }).email) || null;
  } catch {
    return null;
  }
}

// Every email this request can speak for: the reader cookie, plus the
// signed-in account's email when optionalAuth ran.
export function readerEmails(req) {
  const out = new Set();
  const cookieEmail = readerEmailFromCookie(req);
  if (cookieEmail) out.add(cookieEmail);
  if (req.user?.email) out.add(normalizeEmail(req.user.email));
  return [...out];
}

export async function readerStatus(emails) {
  if (!emails.length) return { subscriber: false, member: false };
  const [sub, member] = await Promise.all([
    Subscribers.exists({ email: { $in: emails }, verified: true }),
    Memberships.exists({
      email: { $in: emails },
      status: { $in: [...ACTIVE_MEMBER_STATUSES] },
      currentPeriodEnd: { $gt: new Date() },
    }),
  ]);
  return { subscriber: !!sub, member: !!member };
}

// ---------------------------------------------------------------------------
// Preview: cut at a block boundary (blank line, never inside a ``` fence) once
// previewPercent of the words are in. Always keeps at least one block and
// always locks at least one, so a members article is never fully public.
// ---------------------------------------------------------------------------
function splitBlocks(markdown) {
  const lines = String(markdown || "").split("\n");
  const blocks = [];
  let cur = [];
  let inFence = false;
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    if (!inFence && line.trim() === "") {
      if (cur.length) blocks.push(cur.join("\n"));
      cur = [];
    } else {
      cur.push(line);
    }
  }
  if (cur.length) blocks.push(cur.join("\n"));
  return blocks;
}

const countWords = (s) => String(s || "").split(/\s+/).filter(Boolean).length;

export function buildPreview(markdown, percent = 30) {
  const blocks = splitBlocks(markdown);
  const totalWords = countWords(markdown);
  const pct = Math.min(80, Math.max(10, Number(percent) || 30));
  const target = Math.ceil((totalWords * pct) / 100);

  let keep = 0;
  let words = 0;
  while (keep < blocks.length - 1 && (keep === 0 || words < target)) {
    words += countWords(blocks[keep]);
    keep += 1;
  }

  let previewBlocks = blocks.slice(0, keep);
  let lockedBlocks = blocks.slice(keep);
  // A one-block article: cut that block by words instead.
  if (blocks.length <= 1) {
    const all = String(markdown || "").split(/\s+/).filter(Boolean);
    const cut = Math.max(1, Math.min(all.length - 1, target));
    previewBlocks = [all.slice(0, cut).join(" ") + "…"];
    lockedBlocks = [all.slice(cut).join(" ")];
  }

  const lockedSections = [];
  for (const block of lockedBlocks) {
    if (/^\s*(```|~~~)/.test(block)) continue;
    for (const line of block.split("\n")) {
      const m = /^#{1,3}\s+(.+?)\s*#*\s*$/.exec(line);
      if (m) lockedSections.push(m[1].replace(/[*_`]/g, "").trim());
    }
  }

  return {
    preview: previewBlocks.join("\n\n"),
    lockedSections: lockedSections.slice(0, 12),
    wordCount: totalWords,
  };
}

function lockedCopy(article, extra = {}) {
  const { preview, lockedSections, wordCount } = buildPreview(
    article.markdown,
    article.previewPercent
  );
  const copy = { ...article, markdown: preview, locked: true, lockedSections, wordCount, ...extra };
  delete copy.sanitizedHtml;
  return copy;
}

// Lists (blog index, saved): never per-viewer, so they're safe to cache.
// Members articles always carry only their preview; the article page fetches
// the detail endpoint, which decides access per reader.
export function gateForList(article) {
  if (!article || article.access !== "members") return article;
  return lockedCopy(article);
}

// ---------------------------------------------------------------------------
// Detail: who gets the whole article.
// ---------------------------------------------------------------------------
export async function resolveAccess(article, req) {
  if (article.access !== "members") return { full: true, via: "free" };
  if (isAdminUser(req.user)) return { full: true, via: "admin" };

  let passStatus = null;
  const passToken = String(req.query?.pass || req.get?.("x-article-pass") || "").trim();
  if (passToken) {
    const pass = await ArticlePasses.findOne({ token: passToken, article: article._id }).lean();
    if (!pass) passStatus = "invalid";
    else if (pass.revokedAt) passStatus = "revoked";
    else if (pass.expiresAt <= new Date()) passStatus = "expired";
    else {
      ArticlePasses.updateOne(
        { _id: pass._id },
        { $inc: { opens: 1 }, $set: { lastOpenedAt: new Date() } }
      ).catch((e) => logger.error(`pass open count failed: ${e.message}`));
      recordEvent(req, { articleId: article._id, type: "pass_open" });
      return { full: true, via: "pass", passExpiresAt: pass.expiresAt };
    }
  }

  const emails = readerEmails(req);
  if (emails.length) {
    const status = await readerStatus(emails);
    if (status.subscriber) return { full: true, via: "subscriber" };
    if (status.member) return { full: true, via: "member" };
    const bought = await ArticleUnlocks.exists({ email: { $in: emails }, article: article._id });
    if (bought) return { full: true, via: "purchase" };
  }

  return { full: false, passStatus };
}

export function gateForReader(article, access) {
  if (article.access !== "members") return article;
  if (access.full) {
    const out = { ...article, locked: false, accessVia: access.via };
    if (access.passExpiresAt) out.passExpiresAt = access.passExpiresAt;
    return out;
  }
  return lockedCopy(article, access.passStatus ? { passStatus: access.passStatus } : {});
}
