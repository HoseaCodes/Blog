import os from "os";
import path from "path";
// The Express application, with NO side effects at import time (no DB
// connection, no cron, no app.listen, no build-folder serving). This lets
// integration tests import `app` and drive it with supertest in-process.
// The runtime bootstrap (DB connect, cron, static/SPA serving, listen) lives
// in server.js.
import express from "express";
import logger from "morgan";
import fileUpload from "express-fileupload";
import cors from "cors";
import bodyParser from "body-parser";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import articleRouter from "./routes/articles.js";
import categoryRouter from "./routes/category.js";
import uploadRouter from "./routes/upload.js";
import paymentRouter from "./routes/payment.js";
import productRouter from "./routes/product.js";
import projectRouter from "./routes/project.js";
import roadmapRouter from "./routes/roadmap.js";
import userRouter from "./routes/user.js";
import blogRouter from "./routes/blog.js";
import mediaRouter from "./routes/media.js";
import collaborationRouter from "./routes/collaboration.js";
import analyticsRouter from "./routes/analytics.js";
import analyticsEventsRouter from "./routes/analyticsEvents.js";
import seoRouter from "./routes/seo.js";
import aiRouter from "./routes/ai.js";
import aiArtRouter from "./routes/aiArt.js";
import pointsRouter from "./routes/points.js";
import storeRouter from "./routes/store.js";
import ttsRouter from "./routes/tts.js";
import sitemapRouter from "./routes/sitemap.js";
import socialPreviewRouter from "./routes/socialPreview.js";
import linkedinRouter from "./routes/linkedin.js";
import subscriberRouter from "./routes/subscriber.js";
import apiDocsRouter from "./routes/apiDocs.js";
import paywallRouter from "./routes/paywall.js";
import { stripeWebhook } from "./controllers/paywall.js";

const app = express();

// Canonicalize the apex domain onto www. Storm-Gate's CORS allowlist only
// carries https://www.hoseacodes.com (its Lambda env is at the 4 KB cap), so a
// login from https://hoseacodes.com fails its preflight with "Network Error".
// Page loads only: /api is left alone so webhooks and cross-origin callers
// that target the apex host are not broken by a redirect they can't follow.
app.use((req, res, next) => {
  const host = (req.headers.host || '').toLowerCase().split(':')[0];
  if (
    host === 'hoseacodes.com' &&
    (req.method === 'GET' || req.method === 'HEAD') &&
    !req.path.startsWith('/api')
  ) {
    return res.redirect(301, `https://www.hoseacodes.com${req.originalUrl}`);
  }
  next();
});

app.use(logger("dev"));
// Stripe signs the raw request bytes, so the webhook must read the body
// before express.json() parses it.
app.post("/api/stripe/webhook", express.raw({ type: "application/json" }), stripeWebhook);
app.use(express.json());
// Default allowlist. asperiagames.com is included so the Asperia Games arcade
// (a separate origin) can call the shared points API (/api/points/earn). Ports:
// 3000/3003 = this app; 4321 = asperiagames Astro dev server. Override via the
// CORS_ORIGINS env/secret in production — if that secret is set it REPLACES this
// default, so it must also list the asperiagames origins.
const DEFAULT_CORS_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3003',
  'http://localhost:4321',
  'https://asperiagames.com',
  'https://www.asperiagames.com',
].join(',');
const allowedOrigins = (process.env.CORS_ORIGINS || DEFAULT_CORS_ORIGINS)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow same-origin / non-browser callers (curl, server-to-server, health checks)
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error(`CORS: origin ${origin} not allowed`));
    },
    credentials: true,
  })
);
app.use(cookieParser());
app.use(
  bodyParser.urlencoded({
    extended: true,
  })
);
app.use(
  fileUpload({
    useTempFiles: true,
    // The system temp folder: the app runs as a non-root user that can't
    // write into /app.
    tempFileDir: path.join(os.tmpdir(), "uploads"),
  })
);

// eslint-disable-next-line no-unused-vars
const limiter = rateLimit({
  // windowMs: 15 * 60 * 1000, // 15 minutes
  // max: 100, // Limit each IP to 100 requests per `window` (here, per 15 minutes)
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 100, // Limit each IP to 100 requests per `window` (here, per 1 hour)
  message:
    "Too many accounts created from this IP, please try again after an hour",
  standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
  legacyHeaders: false, // Disable the `X-RateLimit-*` headers
});

// Apply the rate limiting middleware to all requests
// app.use(limiter);

// Put API routes here, before the "catch all" route
app.use('/api', articleRouter);
app.use('/api', categoryRouter);
app.use('/api', uploadRouter);
app.use('/api', paymentRouter);
app.use('/api', productRouter);
app.use('/api', projectRouter);
// Private admin roadmap. Mounted here, above the routers that apply a
// no-path router.use(auth) catch-all (store, media, blog, collaboration),
// so none of them intercept /api/roadmap first.
app.use('/api', roadmapRouter);
app.use('/api/user', userRouter);
// LinkedIn's /callback is intentionally un-gated (LinkedIn's browser redirect
// can't carry our JWT). Must mount before ANY router with a `router.use(auth)`
// catch-all — including storeRouter, which has it at routes/store.js:15.
app.use('/api', linkedinRouter);
// Same ordering rule as linkedinRouter above: the public signup/verify/
// unsubscribe routes must be mounted before any /api router with a
// `router.use(auth)` catch-all (store, media, blog, etc.), otherwise those
// catch-alls 401 first and the request never reaches this router.
app.use('/api/subscribers', subscriberRouter);
// Paywall: public reader endpoints, so it also mounts before the auth
// catch-alls below.
app.use('/api', paywallRouter);
// Public analytics events (views, read depth): same ordering rule.
app.use('/api', analyticsEventsRouter);
// Mount store BEFORE the routers below — they use a no-path
// `router.use(auth)` catch-all that would otherwise intercept the
// public /api/store/items handler (used by /shop/redeem).
app.use('/api', storeRouter);
// Enterprise blog routes
// Mount media router with specific prefix to avoid conflicts with auth middleware
app.use('/api', mediaRouter);
app.use('/api', blogRouter);
app.use('/api', collaborationRouter);
app.use('/api', analyticsRouter);
app.use('/api', seoRouter);
app.use('/api', aiRouter);
app.use('/api', aiArtRouter);
app.use('/api', pointsRouter);
app.use('/api', ttsRouter);
// Unknown /api paths: a JSON 404 rather than the SPA's index.html.
app.use('/api', (req, res) => res.status(404).json({ msg: 'Not found' }));

// Crawler-facing routes (must be at site root, not /api). These carry no
// dependency on the build/ folder, so they live with the API app. The SPA
// static + catch-all (which need build/) are registered in server.js.
app.use('/', sitemapRouter);
app.use('/', socialPreviewRouter);

// Swagger UI at /api-docs. Mounted here rather than in server.js so it is
// registered before the SPA catch-all (`app.get("/*")`, server.js), which
// would otherwise answer /api-docs with index.html. Basic-auth gated in
// production — see routes/apiDocs.js.
app.use('/', apiDocsRouter);

export default app;
