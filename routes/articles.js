import express from 'express';
import {
  getArticle,
  createArticle,
  getArticleByID,
  getAdminArticles,
  getAdminArticleByID,
  conditionalArticle,
  deleteArticle,
  updateArticle,
  updateArticleComment,
  toggleLike,
  toggleSave,
  getSavedArticles
} from '../controllers/article.js';
import {
  getComment,
  createComment,
  deleteComment
} from '../controllers/comment.js';
import rateLimit from 'express-rate-limit';
import { clientIp } from '../utils/analytics.js';
import auth from '../utils/auth.js';
import optionalAuth from '../utils/optionalAuth.js';
import authAdmin from '../utils/authAdmin.js';

const router = express.Router();
const commentRouter = express.Router({mergeParams: true});
router.use('/articles/:id/comments', commentRouter);

// Admin routes — auth-gated; return drafts and archived. Must be registered
// before /articles/:id so the prefix never gets shadowed.
const commentLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => clientIp(req) || req.ip,
  message: { msg: "You're commenting a lot. Try again later." },
});

router.route("/admin/articles").get(auth, authAdmin, getAdminArticles);
router.route("/admin/articles/:id").get(auth, authAdmin, getAdminArticleByID);

// Logged-in user's bookmarks. Must be registered before /articles/:id so
// the literal "saved" path isn't captured as an id.
router.route("/articles/saved").get(auth, getSavedArticles);

router
  .route("/articles")
  .get(getArticle)
  .post(auth, authAdmin, createArticle);

// optionalAuth lets anonymous viewers read; authenticated viewers also get
// per-viewer `liked` and `saved` flags populated on the response.
router
  .route("/articles/:id")
  .get(optionalAuth, getArticleByID)
  .patch(auth, authAdmin, conditionalArticle)
  .delete(auth, authAdmin, deleteArticle)
  // Not authAdmin: older bundles' comment sidebar PUTs { comments }, which the
  // controller now ignores for non-admins. The controller
  // only lets admins change anything else.
  .put(auth, updateArticle);

// Like and save are user-toggled actions: POST to toggle, response includes
// the resulting state. Both require auth — anonymous clicks 401 so the UI
// can redirect to /login.
router.route('/articles/:id/like')
  .post(auth, toggleLike);

router.route('/articles/:id/save')
  .post(auth, toggleSave);

// Reading and posting comments is public; posting is rate limited.
// Overwriting a comment record is admin only.
router.route('/articles/:id/comments')
  .get(optionalAuth, getComment)
  .post(commentLimiter, optionalAuth, createComment)
  .put(auth, authAdmin, updateArticleComment)

commentRouter.route('/:id')
  .delete(auth, deleteComment)

export default router;
