import express from 'express';
import {
  uploadImage,
  destoryImage,
  getAllUploads
} from '../controllers/upload.js';
import auth from "../utils/auth.js";
import authAdmin from "../utils/authAdmin.js";

const router = express.Router();

// Admin only: the Cloudinary account is the site's media library.
router.post("/allImages", auth, authAdmin, getAllUploads);
router.post("/upload", auth, authAdmin, uploadImage);
router.post("/destory", auth, authAdmin, destoryImage);

export default router;
