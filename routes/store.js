import express from 'express';
import auth from '../utils/auth.js';
import {
  listStoreItems,
  redeemItem,
  listMyRedemptions,
  getRedemptionDownload,
} from '../controllers/store.js';

const router = express.Router();

// Public — catalog browsable without login.
router.get('/store/items', listStoreItems);

// Path-scoped: a no-path router.use(auth) here used to 401 public routes in
// routers mounted after this one.
router.use('/store', auth);

router.post('/store/redeem', redeemItem);
router.get('/store/my-redemptions', listMyRedemptions);
router.get('/store/download/:productId', getRedemptionDownload);

export default router;
