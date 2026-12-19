import fs from 'fs';
import dotenv from 'dotenv';
import cloudinary from '../utils/cloudinaryConfig.js';
import Logger from '../utils/logger.js';
import {cache} from '../utils/cache.js';
const logger = new Logger('articles')

dotenv.config();

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/svg+xml'];
// video/quicktime is what an iPhone records (.mov). Cloudinary stores videos
// under a separate resource_type, so they need resource_type: 'video'.
const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
// Cloudinary's standard per-file video limit; larger needs upload_large.
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

// Best-effort cleanup. Throwing here (as this used to) runs outside any request
// handler and crashes the whole process over a stray temp file.
const removeTmp = (path) => {
  fs.unlink(path, err => {
      if (err) console.error(`[upload] could not remove temp file ${path}: ${err.message}`);
  });
}

async function getAllUploads(req, res) {
  try {

    cloudinary.v2.search.expression(
      'folder:HoseaCodes/*' // add your folder
      ).sort_by('created_at','desc').max_results(30).execute().then(result=> {

        res.cookie('cloudinary-cache', result.total_count + "upload", {
          maxAge: 1000 * 60 * 60, // would expire after an hour
          httpOnly: true, // The cookie only accessible by the web server
       })

        cache.set(result.total_count + "upload", {
          status: 'success',
          location: 'cache',
          result: result,
        });

        res.json({
            status: 'success',
            location: 'main',
            result: result,
        });
      });

  } catch (err) {

      logger.error(err);

      return res.status(500).json({ msg: err.message })
  }
}

// Cloudinary reports failures as plain objects ({ message, http_code }) through
// its callback. Throwing one there escapes every try/catch: it surfaced as an
// UnhandledPromiseRejection that killed the Node process (and the Fly machine
// rebooted) mid-request, so the browser only ever saw a dropped connection.
// Answer the request instead, and log to stdout so `fly logs` shows the reason
// (utils/logger.js writes only to a file that a restart wipes).
function respondCloudinaryError(res, err, action) {
  const message = err?.message || String(err);
  const httpCode = err?.http_code;
  console.error(`[upload] Cloudinary ${action} failed${httpCode ? ` (${httpCode})` : ''}: ${message}`);
  logger.error(`Cloudinary ${action} error:`, err);
  if (res.headersSent) return undefined;
  return res.status(502).json({ msg: `Image service error during ${action}: ${message}` });
}

async function uploadImage(req, res) {
  try {
      logger.info('Upload request received:', { 
        hasFiles: !!req.files, 
        filesKeys: req.files ? Object.keys(req.files) : [],
        body: req.body,
        headers: req.headers['content-type']
      });

      if (!req.files || Object.keys(req.files).length === 0) {
        logger.error('No files in request');
        return res.status(400).json({ msg: "No files were uploaded." });
      }

      const file = req.files.file;
      
      if (!file) {
        logger.error('File field not found in req.files');
        return res.status(400).json({ msg: "File field 'file' not found" });
      }

      logger.info('File details:', { 
        name: file.name, 
        size: file.size, 
        mimetype: file.mimetype 
      });

      const isVideo = VIDEO_TYPES.includes(file.mimetype);
      const isImage = IMAGE_TYPES.includes(file.mimetype);

      if (!isImage && !isVideo) {
          removeTmp(file.tempFilePath)
          return res.status(400).json({ msg: "File format not supported. Please upload a JPEG, PNG, GIF, WebP, or SVG image, or an MP4, MOV, or WebM video" })
      }

      if (file.size > (isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES)) {
          removeTmp(file.tempFilePath)
          return res.status(400).json({ msg: `File size too large (max ${isVideo ? 100 : 10}MB)` })
      }

      res.clearCookie('cloudinary-cache');

      // Use folder from request body or default to 'HoseaCodes'
      const folder = req.body.folder || 'HoseaCodes';
      logger.info('Uploading to Cloudinary:', { folder, fileName: file.name });

      const resourceType = isVideo ? 'video' : 'image';
      cloudinary.v2.uploader.upload(file.tempFilePath, { folder, resource_type: resourceType }, async (err, result) => {
          if (err) {
            removeTmp(file.tempFilePath);
            return respondCloudinaryError(res, err, 'upload');
          }

          logger.info('Upload successful:', { 
            public_id: result.public_id, 
            url: result.secure_url 
          });

          removeTmp(file.tempFilePath)

          res.json({ 
            result,
            media: {
              _id: result.public_id,
              url: result.secure_url,
              originalName: file.name,
              cloudinaryId: result.public_id,
              resourceType: result.resource_type,
              format: result.format,
              size: result.bytes
            }
          })
      })

  } catch (err) {
      logger.error('Upload error:', { error: err.message, stack: err.stack });
      return res.status(500).json({ msg: err.message })
  }
}

async function destoryImage(req, res) {
  try {

    const { public_id } = req.body;

    if (!public_id) return res.status(400).json({ msg: 'No images Selected' });

    res.clearCookie('cloudinary-cache');

     await cloudinary.v2.uploader.destroy(public_id, async (err, result) => {
          if (err) return respondCloudinaryError(res, err, 'delete');

          res.json({ msg: 'Deleted Image' })
      });

  } catch (err) {
      return res.status(500).json({ msg: err.message })
  }

}


export {
  uploadImage,
  destoryImage,
  getAllUploads
  };
