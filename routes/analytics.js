import express from 'express';
import {
  getArticleStats,
  getPerformanceMetrics,
  getTopArticles,
  getReaderDemographics,
  getTrafficSources,
  getEngagementMetrics,
  getConversionMetrics,
  getRealTimeStats,
  exportAnalytics,
  getOverview
} from '../controllers/analytics.js';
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

router.route('/analytics/article/:id')
  .get(getArticleStats);

router.route('/analytics/performance')
  .get(getPerformanceMetrics);

router.route('/analytics/top-articles')
  .get(getTopArticles);

router.route('/analytics/demographics/:id')
  .get(getReaderDemographics);

router.route('/analytics/traffic-sources/:id')
  .get(getTrafficSources);

router.route('/analytics/engagement/:id')
  .get(getEngagementMetrics);

router.route('/analytics/conversions')
  .get(getConversionMetrics);

router.route('/analytics/realtime')
  .get(getRealTimeStats);

router.route('/analytics/export')
  .get(exportAnalytics);

export default router;
