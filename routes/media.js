import express from 'express';
import {
  getMediaLibrary,
  deleteMedia,
  updateMediaMetadata,
  searchMedia,
  createFolder,
  getMediaStats
} from '../controllers/media.js';
import auth from '../utils/auth.js';
import authAdmin from '../utils/authAdmin.js';

const router = express.Router();

// Path-scoped: this router is mounted at /api, so a no-path router.use would
// also run on requests bound for every later router.
// The media library is the editor's: admin only, the search included (it
// passes the query to Cloudinary's search).
router.use('/media', auth, authAdmin);

router.route('/media/library')
  .get(getMediaLibrary);

router.route('/media/search')
  .get(searchMedia);


// Note: Media upload is handled by /api/upload route (see routes/upload.js)
// Use the existing upload endpoint for uploading media files

router.route('/media')
  .delete(deleteMedia);

router.route('/media/metadata')
  .put(updateMediaMetadata);

router.route('/media/folder')
  .post(createFolder);

router.route('/media/stats')
  .get(getMediaStats);

export default router;
