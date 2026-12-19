import express from "express";
import rateLimit from "express-rate-limit";
import { clientIp } from "../utils/analytics.js";
import { trackView, trackEngagement } from "../controllers/analytics.js";

// Public reader events. Mounted in app.js before the routers that apply a
// no-path router.use(auth) catch-all, otherwise anonymous readers get 401.
const router = express.Router();

const eventLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  // Behind Fly's proxy req.ip is the proxy; key on the real client.
  keyGenerator: (req) => clientIp(req) || req.ip,
  message: { msg: "Too many requests." },
});

router.post("/analytics/event", eventLimiter, trackView);
// Older bundles post views here.
router.post("/analytics/view", eventLimiter, trackView);
router.post("/analytics/engagement", eventLimiter, trackEngagement);

export default router;
