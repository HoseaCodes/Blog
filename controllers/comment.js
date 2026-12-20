import Comments from '../models/comment.js';
import Logger from '../utils/logger.js';
import { findPublicArticle } from '../utils/publicArticle.js';

const logger = new Logger('comments')

const ADMIN_ROLE = 1;

const COMMENT_MAX = 2000;

// Public: the comments on one article (by id or slug). Commenters' emails are
// only included for an admin.
async function getComment(req, res) {
    try {
        const article = await findPublicArticle(req.params.id, { _id: 1 });
        if (!article) return res.json({ status: 'success', comments: [], result: 0 });

        const admin = req.user?.role === ADMIN_ROLE || req.user?.role === 'admin';
        const comments = await Comments.find({ blog: article._id })
            .select(admin ? '' : '-email')
            .sort({ createdAt: 1 })
            .limit(500)
            .lean();

        res.json({ status: 'success', comments, result: comments.length });
    } catch (err) {
        logger.error(err);
        return res.status(500).json({ msg: 'Could not load comments' });
    }
}

// Public, rate limited in routes/articles.js. Signed-in readers comment under
// their account name; everyone else is "Anonymous". Names and emails sent in
// the body are ignored so nobody can post as someone else.
async function createComment(req, res) {
  try {
    const text = typeof req.body?.comment === 'string' ? req.body.comment.trim() : '';
    if (!text) return res.status(400).json({ msg: 'Write a comment first.' });
    if (text.length > COMMENT_MAX) {
      return res.status(400).json({ msg: `Comments can be up to ${COMMENT_MAX} characters.` });
    }

    const article = await findPublicArticle(req.params.id, { _id: 1 });
    if (!article) return res.status(404).json({ msg: 'Article not found' });

    await Comments.create({
      name: String(req.user?.name || 'Anonymous').slice(0, 80),
      email: req.user?.email || 'anonymous',
      comment: text,
      postId: String(article._id),
      blog: article._id,
      date: new Date().toISOString(),
    });

    logger.info(`New comment on ${article._id}`);
    res.json({ msg: 'Created a new comment' });
  } catch (err) {
    logger.error(err);
    return res.status(500).json({ msg: 'Could not save your comment' });
  }
}

async function deleteComment(req, res) {
    try {
        if (req.user?.role !== ADMIN_ROLE) {
            return res.status(403).json({ msg: 'Only admins can delete comments.' });
        }

        const commentId = req.params.id;
        const deleted = await Comments.findByIdAndDelete(commentId);
        if (!deleted) return res.status(404).json({ msg: 'Comment not found.' });

        logger.info(`Comment ${commentId} deleted by admin ${req.user.id}`);
        res.clearCookie('comments-cache');
        res.json({ msg: 'Comment deleted' });
    } catch (err) {
        logger.error(err);
        return res.status(500).json({ msg: err.message });
    }
}

export {
  createComment,
  getComment,
  deleteComment
};
