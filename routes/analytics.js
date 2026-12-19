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

// Protected routes
router.use(auth);

// The editor's Analytics tab.
router.get('/analytics/overview', authAdmin, getOverview);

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
