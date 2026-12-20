import express from 'express';
import { getOverview } from '../controllers/analytics.js';
import auth from '../utils/auth.js';
import authAdmin from '../utils/authAdmin.js';

const router = express.Router();

// Public reader events live in routes/analyticsEvents.js.

// The editor's analytics: admin only.
// Path-scoped: this router is mounted at /api, so a no-path router.use would
// also run on requests bound for every later router.
router.use('/analytics', auth, authAdmin);

// The editor's Analytics tab.
router.get('/analytics/overview', getOverview);

export default router;
