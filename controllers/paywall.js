import crypto from "crypto";
import mongoose from "mongoose";
import Articles from "../models/article.js";
import ArticlePasses from "../models/articlePass.js";
import ArticleUnlocks from "../models/articleUnlock.js";
import Memberships from "../models/membership.js";
import Subscribers from "../models/subscriber.js";
import { recordEvent } from "../utils/analytics.js";
import Logger from "../utils/logger.js";
import { findPublicArticle } from "../utils/publicArticle.js";
import { getStripe } from "../utils/stripe.js";
import { sendVerifyEmail, sendReaderSignInEmail, safeNextPath } from "../utils/email.js";
import {
  DEFAULT_PASS_DAYS,
  clearReaderCookie,
  normalizeEmail,
  readerEmails,
  readerStatus,
  setReaderCookie,
  signLoginToken,
  verifyLoginToken,
} from "../utils/paywall.js";

const logger = new Logger("paywall");
const SITE_URL = (process.env.SITE_URL || "https://www.hoseacodes.com").replace(/\/$/, "");
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const GENERIC_SENT = "Check your inbox for a link to keep reading.";

const articlePath = (a) => `/blog/${a.slug || a._id}`;


// ---------------------------------------------------------------------------
// Public config: which paid options exist. The paywall hides what isn't set up.
// ---------------------------------------------------------------------------
let membershipCache = { at: 0, value: null };
async function membershipOffer() {
  const priceId = process.env.STRIPE_MEMBERSHIP_PRICE_ID;
  const stripe = getStripe();
  if (!priceId || !stripe) return null;
  if (Date.now() - membershipCache.at < 60 * 60 * 1000) return membershipCache.value;
  try {
    const price = await stripe.prices.retrieve(priceId);
    const value = {
      amount: price.unit_amount,
      currency: price.currency,
      interval: price.recurring?.interval || "month",
    };
    membershipCache = { at: Date.now(), value };
    return value;
  } catch (err) {
    logger.error(`membership price lookup failed: ${err.message}`);
    membershipCache = { at: Date.now(), value: null };
    return null;
  }
}

export async function getConfig(req, res) {
  const membership = await membershipOffer();
  return res.json({ payments: !!getStripe(), membership });
}

export async function getMe(req, res) {
  const emails = readerEmails(req);
  const status = await readerStatus(emails);
  return res.json({ email: emails[0] || null, ...status });
}

export async function signOut(req, res) {
  clearReaderCookie(res);
  return res.json({ ok: true });
}

// ---------------------------------------------------------------------------
// Subscribers read free. A verified subscriber gets a sign-in link; anyone
// else is subscribed (double opt-in) and confirming unlocks the article.
// The response never says which happened, so the list can't be probed.
// ---------------------------------------------------------------------------
export async function requestSubscriberAccess(req, res) {
  try {
    const email = normalizeEmail(req.body?.email);
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ msg: "Please enter a valid email address." });
    }
    const next = safeNextPath(req.body?.next);
    recordEvent(req, { articleId: req.body?.articleId, type: "signup_request" });

    const sub = await Subscribers.findOne({ email });
    if (sub?.verified) {
      sendReaderSignInEmail(email, signLoginToken(email), next).catch((err) =>
        logger.error(`sign-in email failed: ${err.message}`)
      );
      return res.json({ status: "success", msg: GENERIC_SENT });
    }

    const verifyToken = crypto.randomBytes(24).toString("hex");
    const verifyTokenExpiresAt = new Date(Date.now() + DAY_MS);
    if (sub) {
      sub.verifyToken = verifyToken;
      sub.verifyTokenExpiresAt = verifyTokenExpiresAt;
      sub.source = "paywall";
      if (!sub.unsubscribeToken) sub.unsubscribeToken = crypto.randomBytes(24).toString("hex");
      await sub.save();
    } else {
      await Subscribers.create({
        email,
        verifyToken,
        verifyTokenExpiresAt,
        unsubscribeToken: crypto.randomBytes(24).toString("hex"),
        source: "paywall",
      });
    }
    sendVerifyEmail(email, verifyToken, next).catch((err) =>
      logger.error(`verify email failed: ${err.message}`)
    );
    return res.json({ status: "success", msg: GENERIC_SENT });
  } catch (err) {
    logger.error(err);
    return res.status(500).json({ msg: "Something went wrong. Try again." });
  }
}

export async function claimReaderLink(req, res) {
  const email = verifyLoginToken(req.body?.token || req.query?.token);
  if (!email) return res.status(410).json({ msg: "This link has expired. Ask for a new one." });
  const sub = await Subscribers.exists({ email, verified: true });
  if (!sub) return res.status(403).json({ msg: "This email isn't subscribed." });
  setReaderCookie(res, email);
  return res.json({ ok: true, email });
}

// ---------------------------------------------------------------------------
// Stripe checkout
// ---------------------------------------------------------------------------
export async function createCheckout(req, res) {
  try {
    const stripe = getStripe();
    if (!stripe) return res.status(503).json({ msg: "Payments aren't available right now." });

    const plan = req.body?.plan === "membership" ? "membership" : "article";
    const article = await findPublicArticle(req.body?.articleId);
    if (!article) return res.status(404).json({ msg: "Article not found." });

    const back = `${SITE_URL}${articlePath(article)}`;
    const email = readerEmails(req)[0];
    const common = {
      success_url: `${back}?checkout={CHECKOUT_SESSION_ID}`,
      cancel_url: back,
      allow_promotion_codes: true,
      ...(email ? { customer_email: email } : {}),
    };

    let session;
    if (plan === "membership") {
      const price = process.env.STRIPE_MEMBERSHIP_PRICE_ID;
      if (!price) return res.status(400).json({ msg: "Membership isn't available." });
      session = await stripe.checkout.sessions.create({
        ...common,
        mode: "subscription",
        line_items: [{ price, quantity: 1 }],
        metadata: { kind: "membership", articleId: String(article._id) },
        subscription_data: { metadata: { kind: "membership" } },
      });
    } else {
      if (article.access !== "members" || !(article.price > 0)) {
        return res.status(400).json({ msg: "This article can't be bought on its own." });
      }
      session = await stripe.checkout.sessions.create({
        ...common,
        mode: "payment",
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "usd",
              unit_amount: Math.round(article.price),
              product_data: { name: article.title.slice(0, 250) },
            },
          },
        ],
        metadata: { kind: "article", articleId: String(article._id) },
      });
    }
    recordEvent(req, { articleId: article._id, type: "checkout_start", plan });
    return res.json({ url: session.url });
  } catch (err) {
    logger.error(`checkout failed: ${err.message}`);
    return res.status(500).json({ msg: "Checkout couldn't start. Try again." });
  }
}

const periodEnd = (sub) => {
  const ts = sub?.current_period_end ?? sub?.items?.data?.[0]?.current_period_end;
  return ts ? new Date(ts * 1000) : null;
};

// Idempotent: the webhook and the post-checkout claim can both call this.
export async function recordCheckoutSession(session) {
  const email = normalizeEmail(session.customer_details?.email || session.customer_email);
  if (!email) return null;
  const kind = session.metadata?.kind;

  if (kind === "article") {
    if (session.payment_status !== "paid") return null;
    const articleId = session.metadata?.articleId;
    if (!mongoose.isValidObjectId(articleId)) return null;
    await ArticleUnlocks.updateOne(
      { stripeSessionId: session.id },
      {
        $setOnInsert: {
          email,
          article: articleId,
          amount: session.amount_total || 0,
          currency: session.currency || "usd",
        },
      },
      { upsert: true }
    );
    recordPurchase(session, kind);
    return { email, kind };
  }

  if (kind === "membership") {
    let sub = session.subscription;
    if (sub && typeof sub === "string") sub = await getStripe().subscriptions.retrieve(sub);
    if (!sub) return null;
    await Memberships.updateOne(
      { email },
      {
        $set: {
          stripeCustomerId: typeof session.customer === "string" ? session.customer : session.customer?.id || null,
          stripeSubscriptionId: sub.id,
          status: sub.status,
          currentPeriodEnd: periodEnd(sub),
        },
      },
      { upsert: true }
    );
    recordPurchase(session, kind);
    return { email, kind };
  }
  return null;
}

// The webhook and the claim both land here; the session id keeps it to one row.
function recordPurchase(session, kind) {
  recordEvent(null, {
    articleId: session.metadata?.articleId,
    type: "purchase",
    value: session.amount_total || 0,
    plan: kind,
    dedupeKey: `purchase:${session.id}`,
  });
}

export async function claimCheckout(req, res) {
  try {
    const stripe = getStripe();
    if (!stripe) return res.status(503).json({ msg: "Payments aren't available right now." });
    const id = String(req.body?.sessionId || req.query?.session_id || "");
    if (!/^cs_[A-Za-z0-9_]+$/.test(id)) return res.status(400).json({ msg: "Invalid checkout." });

    const session = await stripe.checkout.sessions.retrieve(id, { expand: ["subscription"] });
    if (session.status !== "complete") return res.status(402).json({ msg: "Payment isn't complete." });
    const result = await recordCheckoutSession(session);
    if (!result) return res.status(402).json({ msg: "Payment isn't complete." });
    setReaderCookie(res, result.email);
    return res.json({ ok: true, kind: result.kind });
  } catch (err) {
    logger.error(`claim failed: ${err.message}`);
    return res.status(500).json({ msg: "We couldn't confirm your payment yet. Refresh in a moment." });
  }
}

// Mounted in app.js with express.raw() BEFORE express.json(), because the
// signature is computed over the exact bytes Stripe sent.
export async function stripeWebhook(req, res) {
  const stripe = getStripe();
  const whsec = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !whsec) return res.status(503).send("not configured");

  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, req.headers["stripe-signature"], whsec);
  } catch (err) {
    logger.error(`webhook signature rejected: ${err.message}`);
    return res.status(400).send("bad signature");
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
        await recordCheckoutSession(event.data.object);
        break;
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const sub = event.data.object;
        await Memberships.updateOne(
          { stripeSubscriptionId: sub.id },
          { $set: { status: sub.status, currentPeriodEnd: periodEnd(sub) } }
        );
        break;
      }
      default:
        break;
    }
    return res.json({ received: true });
  } catch (err) {
    logger.error(`webhook ${event.type} failed: ${err.message}`);
    return res.status(500).send("handler failed");
  }
}

// ---------------------------------------------------------------------------
// Pass links (admin)
// ---------------------------------------------------------------------------
const passUrl = (article, token) => `${SITE_URL}${articlePath(article)}?pass=${token}`;

function passView(pass, article) {
  return {
    _id: pass._id,
    label: pass.label,
    expiresAt: pass.expiresAt,
    revokedAt: pass.revokedAt,
    opens: pass.opens,
    lastOpenedAt: pass.lastOpenedAt,
    createdAt: pass.createdAt,
    url: passUrl(article, pass.token),
  };
}

const clampDays = (d) => Math.min(365, Math.max(1, Number(d) || DEFAULT_PASS_DAYS));

// Admin pass-link handlers. Express 4 doesn't catch async errors, so without
// this a malformed id or a database error leaves the request hanging.
const passHandler = (fn) => async (req, res) => {
  try {
    return await fn(req, res);
  } catch (err) {
    if (err?.name === "CastError") return res.status(404).json({ msg: "Not found." });
    logger.error(err);
    return res.status(500).json({ msg: "Couldn't update pass links. Try again." });
  }
};

export const listPasses = passHandler(async (req, res) => {
  const article = await Articles.findById(req.params.articleId).lean();
  if (!article) return res.status(404).json({ msg: "Article not found." });
  const passes = await ArticlePasses.find({ article: article._id }).sort({ createdAt: -1 }).lean();
  return res.json({ passes: passes.map((p) => passView(p, article)) });
});

export const createPass = passHandler(async (req, res) => {
  const article = await Articles.findById(req.body?.articleId).lean();
  if (!article) return res.status(404).json({ msg: "Article not found." });
  const pass = await ArticlePasses.create({
    token: crypto.randomBytes(18).toString("base64url"),
    article: article._id,
    label: String(req.body?.label || "").slice(0, 80),
    expiresAt: new Date(Date.now() + clampDays(req.body?.days) * DAY_MS),
    createdBy: req.user?.email || null,
  });
  return res.status(201).json({ pass: passView(pass.toObject(), article) });
});

export const revokePass = passHandler(async (req, res) => {
  const pass = await ArticlePasses.findByIdAndUpdate(
    req.params.id,
    { $set: { revokedAt: new Date() } },
    { new: true }
  ).lean();
  if (!pass) return res.status(404).json({ msg: "Pass not found." });
  const article = await Articles.findById(pass.article).lean();
  return res.json({ pass: passView(pass, article || { _id: pass.article }) });
});

export const extendPass = passHandler(async (req, res) => {
  const pass = await ArticlePasses.findById(req.params.id);
  if (!pass) return res.status(404).json({ msg: "Pass not found." });
  const from = Math.max(Date.now(), pass.expiresAt.getTime());
  pass.expiresAt = new Date(from + clampDays(req.body?.days) * DAY_MS);
  pass.revokedAt = null;
  await pass.save();
  const article = await Articles.findById(pass.article).lean();
  return res.json({ pass: passView(pass.toObject(), article || { _id: pass.article }) });
});
