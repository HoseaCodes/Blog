import express from "express";
import rateLimit from "express-rate-limit";
import { clientIp } from "../utils/analytics.js";
import auth from "../utils/auth.js";
import optionalAuth from "../utils/optionalAuth.js";
import authAdmin from "../utils/authAdmin.js";
import {
  getConfig,
  getMe,
  signOut,
  requestSubscriberAccess,
  claimReaderLink,
  createCheckout,
  claimCheckout,
  listPasses,
  createPass,
  revokePass,
  extendPass,
} from "../controllers/paywall.js";

const router = express.Router();

// Emails go out from this route, so cap it per IP.
const emailLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  // Behind Fly's proxy req.ip is the proxy; key on the real client.
  keyGenerator: (req) => clientIp(req) || req.ip,
  message: { msg: "Too many requests. Try again later." },
});

router.get("/paywall/config", getConfig);
router.get("/paywall/me", optionalAuth, getMe);
router.post("/paywall/signout", signOut);
router.post("/paywall/subscriber-access", emailLimiter, requestSubscriberAccess);
router.post("/paywall/reader/claim", claimReaderLink);
router.post("/paywall/checkout", optionalAuth, createCheckout);
router.post("/paywall/checkout/claim", claimCheckout);

router.get("/paywall/passes/:articleId", auth, authAdmin, listPasses);
router.post("/paywall/passes", auth, authAdmin, createPass);
router.post("/paywall/passes/:id/revoke", auth, authAdmin, revokePass);
router.post("/paywall/passes/:id/extend", auth, authAdmin, extendPass);

export default router;
