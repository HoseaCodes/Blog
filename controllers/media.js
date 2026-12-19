import cloudinary, { isCloudinaryConfigured } from '../utils/cloudinaryConfig.js';
import dotenv from 'dotenv';
import Logger from '../utils/logger.js';

dotenv.config();

const logger = new Logger('media');

// Get media library
export async function getMediaLibrary(req, res) {
  try {
    logger.info('Media library request:', { folder: req.query.folder });
    
    // Check if Cloudinary is configured
    if (!isCloudinaryConfigured()) {
      logger.error('Cloudinary not configured');
      return res.status(400).json({ 
        msg: 'Media service not configured',
        media: [],
        folders: [],
        total: 0
      });
    }

    const { folder } = req.query;
    
    // The editor uploads to the top-level "blog-articles" folder, but this only
    // listed HoseaCodes/*, so nothing uploaded from the editor ever showed up
    // in its own media library. List both by default.
    const searchExpression = folder
      ? `folder:HoseaCodes/${folder}/*`
      : 'folder:HoseaCodes/* OR folder:blog-articles/*';
    
    logger.info('Cloudinary search:', { expression: searchExpression });
    
    const result = await cloudinary.v2.search
      .expression(searchExpression)
      .sort_by('created_at', 'desc')
      .max_results(100)
      .execute();

    logger.info(`Returning ${result.total_count} media items`);
    
    res.json({
      status: 'success',
      media: result.resources,
      folders: result.folders || [],
      total: result.total_count
    });
  } catch (err) {
    logger.error(err);
    return res.status(500).json({ msg: err.message });
  }
}

// Delete media (using existing destroy functionality)
export async function deleteMedia(req, res) {
  try {
    const { public_id, resource_type } = req.body;
    if (!public_id) return res.status(400).json({ msg: 'public_id is required' });

    // Videos live under resource_type "video"; destroying with the default
    // ("image") finds nothing. Cloudinary reports that as { result: 'not found' }
    // rather than an error, so check the result instead of assuming success.
    const type = ['image', 'video', 'raw'].includes(resource_type) ? resource_type : 'image';
    const result = await cloudinary.v2.uploader.destroy(public_id, { resource_type: type });
    if (result?.result !== 'ok') {
      return res.status(404).json({ msg: `Media not deleted: ${result?.result || 'unknown result'}` });
    }
    
    logger.info(`Media deleted: ${public_id}`);
    
    res.json({
      status: 'success',
      msg: 'Media deleted successfully'
    });
  } catch (err) {
    logger.error(err);
    return res.status(500).json({ msg: err.message });
  }
}

// Update media metadata
export async function updateMediaMetadata(req, res) {
  try {
    const { public_id, context } = req.body;
    
    const result = await cloudinary.v2.uploader.explicit(public_id, {
      type: 'upload',
      context: context
    });
    
    logger.info(`Metadata updated for: ${public_id}`);
    
    res.json({
      status: 'success',
      result
    });
  } catch (err) {
    logger.error(err);
    return res.status(500).json({ msg: err.message });
  }
}

// Search media
export async function searchMedia(req, res) {
  try {
    const { query } = req.query;
    
    const result = await cloudinary.v2.search
      .expression(query)
      .max_results(50)
      .execute();
    
    res.json({
      status: 'success',
      results: result.resources
    });
  } catch (err) {
    logger.error(err);
    return res.status(500).json({ msg: err.message });
  }
}

// Create folder (Note: Cloudinary creates folders implicitly)
export async function createFolder(req, res) {
  try {
    const { name } = req.body;
    
    // Cloudinary doesn't have explicit folder creation
    // Folders are created when uploading to them
    res.json({
      status: 'success',
      msg: `Folder ${name} will be created on first upload`,
      folder: `HoseaCodes/${name}`
    });
  } catch (err) {
    logger.error(err);
    return res.status(500).json({ msg: err.message });
  }
}

// Get media stats
export async function getMediaStats(req, res) {
  try {
    const usage = await cloudinary.v2.api.usage();
    
    res.json({
      status: 'success',
      stats: usage
    });
  } catch (err) {
    logger.error(err);
    return res.status(500).json({ msg: err.message });
  }
}
