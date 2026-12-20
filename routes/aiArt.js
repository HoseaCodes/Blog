import express from 'express';
import auth from '../utils/auth.js';
import rateLimit from 'express-rate-limit';
import { clientIp } from '../utils/analytics.js';
import {
  generatePreview,
  getDownloadUrl,
  listMyPurchases,
  getPaypalConfig,
  createOrderForArt,
  captureOrderForArt,
  purchaseWithPoints,
} from '../controllers/aiArt.js';

const router = express.Router();

router.get('/ai-art/paypal-config', getPaypalConfig);

// Path-scoped: this router is mounted at /api, so a no-path router.use would
// also run on requests bound for every later router.
router.use('/ai-art', auth);

// Each preview is a paid image generation: a few per user per day.
const previewLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  max: Number(process.env.AI_ART_PREVIEWS_PER_DAY || 5),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req.user?.id ? `u:${req.user.id}` : `ip:${clientIp(req) || req.ip}`),
  message: { msg: "You've reached today's limit for AI art previews. Try again tomorrow." },
});

router.post('/ai-art/preview', previewLimiter, generatePreview);
router.get('/ai-art/download/:productId', getDownloadUrl);
router.get('/ai-art/my-purchases', listMyPurchases);
router.post('/ai-art/orders', createOrderForArt);
router.post('/ai-art/orders/capture', captureOrderForArt);
router.post('/ai-art/purchase-with-points', purchaseWithPoints);

export default router;
