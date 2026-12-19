import cloudinary from 'cloudinary';
import fs from 'fs';
import { uploadImage, destoryImage, getAllUploads } from '../../../controllers/upload.js';
import Logger from '../../../utils/logger.js';
import { cache } from '../../../utils/cache.js';

jest.mock('cloudinary');
jest.mock('fs');
jest.mock('../../../utils/logger.js');
jest.mock('../../../utils/cache.js');

describe('Upload Controller', () => {
  let req, res;
  let loggerMock;

  beforeEach(() => {
    req = {
      files: {},
      body: {},
      headers: {}
    };

    res = {
      json: jest.fn().mockReturnThis(),
      status: jest.fn().mockReturnThis(),
      clearCookie: jest.fn().mockReturnThis(),
      cookie: jest.fn().mockReturnThis()
    };

    loggerMock = {
      info: jest.fn(),
      error: jest.fn()
    };

    Logger.mockImplementation(() => loggerMock);
    fs.unlink = jest.fn((path, callback) => callback(null));

    jest.clearAllMocks();
  });

  describe('uploadImage', () => {
    it('should return error if no files are uploaded', async () => {
      req.files = {};

      await uploadImage(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ msg: 'No files were uploaded.' });
    });

    it('should return error if file field is missing', async () => {
      req.files = { image: {} };

      await uploadImage(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ msg: "File field 'file' not found" });
    });

    it('should return error if file size exceeds limit', async () => {
      req.files = {
        file: {
          name: 'large-file.jpg',
          size: 15 * 1024 * 1024, // 15MB
          mimetype: 'image/jpeg',
          tempFilePath: '/tmp/large-file.jpg'
        }
      };

      await uploadImage(req, res);

      expect(fs.unlink).toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ 
        msg: 'File size too large (max 10MB)' 
      });
    });

    it('should return error if file type is not allowed', async () => {
      req.files = {
        file: {
          name: 'document.pdf',
          size: 2 * 1024 * 1024,
          mimetype: 'application/pdf',
          tempFilePath: '/tmp/document.pdf'
        }
      };

      await uploadImage(req, res);

      expect(fs.unlink).toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ 
        msg: 'File format not supported. Please upload a JPEG, PNG, GIF, WebP, or SVG image, or an MP4, MOV, or WebM video' 
      });
    });

    it('should upload image successfully with default folder', async () => {
      req.files = {
        file: {
          name: 'test-image.jpg',
          size: 2 * 1024 * 1024,
          mimetype: 'image/jpeg',
          tempFilePath: '/tmp/test-image.jpg'
        }
      };
      req.body = {};

      const mockCloudinaryResult = {
        public_id: 'HoseaCodes/test-image',
        secure_url: 'https://res.cloudinary.com/test/image/upload/v123/HoseaCodes/test-image.jpg',
        format: 'jpg',
        bytes: 2097152
      };

      cloudinary.v2 = {
        uploader: {
          upload: jest.fn((path, options, callback) => {
            callback(null, mockCloudinaryResult);
          })
        }
      };

      await uploadImage(req, res);

      expect(cloudinary.v2.uploader.upload).toHaveBeenCalledWith(
        '/tmp/test-image.jpg',
        { folder: 'HoseaCodes', resource_type: 'image' },
        expect.any(Function)
      );
      expect(fs.unlink).toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          result: mockCloudinaryResult,
          media: {
            _id: 'HoseaCodes/test-image',
            url: mockCloudinaryResult.secure_url,
            originalName: 'test-image.jpg',
            cloudinaryId: 'HoseaCodes/test-image',
            format: 'jpg',
            size: 2097152
          }
        })
      );
    });

    it('should upload image successfully with custom folder', async () => {
      req.files = {
        file: {
          name: 'article-image.png',
          size: 1 * 1024 * 1024,
          mimetype: 'image/png',
          tempFilePath: '/tmp/article-image.png'
        }
      };
      req.body = { folder: 'blog-articles' };

      const mockCloudinaryResult = {
        public_id: 'HoseaCodes/blog-articles/article-image',
        secure_url: 'https://res.cloudinary.com/test/image/upload/v123/HoseaCodes/blog-articles/article-image.png',
        format: 'png',
        bytes: 1048576
      };

      cloudinary.v2 = {
        uploader: {
          upload: jest.fn((path, options, callback) => {
            callback(null, mockCloudinaryResult);
          })
        }
      };

      await uploadImage(req, res);

      expect(cloudinary.v2.uploader.upload).toHaveBeenCalledWith(
        '/tmp/article-image.png',
        { folder: 'blog-articles', resource_type: 'image' },
        expect.any(Function)
      );
    });

    it('should support multiple image formats', async () => {
      const formats = [
        { name: 'image.gif', type: 'image/gif' },
        { name: 'image.webp', type: 'image/webp' },
        { name: 'image.svg', type: 'image/svg+xml' }
      ];

      for (const format of formats) {
        req.files = {
          file: {
            name: format.name,
            size: 500 * 1024,
            mimetype: format.type,
            tempFilePath: `/tmp/${format.name}`
          }
        };
        req.body = {};

        const mockResult = {
          public_id: `HoseaCodes/${format.name}`,
          secure_url: `https://res.cloudinary.com/test/image/upload/v123/${format.name}`,
          format: format.name.split('.')[1],
          bytes: 512000
        };

        cloudinary.v2 = {
          uploader: {
            upload: jest.fn((path, options, callback) => {
              callback(null, mockResult);
            })
          }
        };

        await uploadImage(req, res);

        expect(res.json).toHaveBeenCalled();
        jest.clearAllMocks();
      }
    });
    it('uploads an iPhone .mov video with resource_type video', async () => {
      req.files = {
        file: {
          name: 'IMG_0412.MOV',
          size: 45 * 1024 * 1024,
          mimetype: 'video/quicktime',
          tempFilePath: '/tmp/IMG_0412.MOV'
        }
      };
      req.body = { folder: 'blog-articles' };
      cloudinary.v2 = {
        uploader: {
          upload: jest.fn((path, options, callback) => {
            callback(null, { public_id: 'blog-articles/IMG_0412', secure_url: 'https://res.cloudinary.com/x/video/upload/v1/blog-articles/IMG_0412.mov', resource_type: 'video', format: 'mov', bytes: 45 * 1024 * 1024 });
          })
        }
      };

      await uploadImage(req, res);

      expect(cloudinary.v2.uploader.upload).toHaveBeenCalledWith(
        '/tmp/IMG_0412.MOV',
        { folder: 'blog-articles', resource_type: 'video' },
        expect.any(Function)
      );
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        media: expect.objectContaining({ resourceType: 'video' })
      }));
    });

    it('rejects videos over 100MB', async () => {
      req.files = {
        file: { name: 'long.mp4', size: 101 * 1024 * 1024, mimetype: 'video/mp4', tempFilePath: '/tmp/long.mp4' }
      };

      await uploadImage(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ msg: 'File size too large (max 100MB)' });
    });

    it('responds 502 instead of throwing when Cloudinary rejects the upload', async () => {
      // Regression: the controller used to `throw err` inside this callback,
      // which escaped the try/catch and crashed the process in production.
      req.files = {
        file: {
          name: 'photo.jpg',
          size: 1024,
          mimetype: 'image/jpeg',
          tempFilePath: '/tmp/photo.jpg'
        }
      };
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
      const cloudinaryError = { message: 'Invalid cloud_name your-cloudinary-name', http_code: 401 };
      let callbackThrew = false;

      cloudinary.v2 = {
        uploader: {
          upload: jest.fn((path, options, callback) => {
            try {
              const ret = callback(cloudinaryError);
              if (ret && typeof ret.catch === 'function') ret.catch(() => { callbackThrew = true; });
            } catch (e) {
              callbackThrew = true;
            }
          })
        }
      };

      await uploadImage(req, res);
      await new Promise((resolve) => setImmediate(resolve));

      expect(callbackThrew).toBe(false);
      expect(res.status).toHaveBeenCalledWith(502);
      expect(res.json).toHaveBeenCalledWith({
        msg: 'Image service error during upload: Invalid cloud_name your-cloudinary-name'
      });
      expect(fs.unlink).toHaveBeenCalledWith('/tmp/photo.jpg', expect.any(Function));
      expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('(401)'));
      consoleError.mockRestore();
    });
  });

  describe('destoryImage', () => {
    it('should delete image successfully', async () => {
      req.body = { public_id: 'HoseaCodes/test-image' };

      cloudinary.v2 = {
        uploader: {
          destroy: jest.fn((publicId, callback) => {
            callback(null, { result: 'ok' });
          })
        }
      };

      await destoryImage(req, res);

      expect(res.clearCookie).toHaveBeenCalledWith('cloudinary-cache');
      expect(cloudinary.v2.uploader.destroy).toHaveBeenCalledWith(
        'HoseaCodes/test-image',
        expect.any(Function)
      );
      expect(res.json).toHaveBeenCalledWith({ msg: 'Deleted Image' });
    });

    it('should return error if no public_id is provided', async () => {
      req.body = {};

      await destoryImage(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ msg: 'No images Selected' });

    });

    it('responds 502 instead of throwing when Cloudinary rejects the delete', async () => {
      req.body = { public_id: 'HoseaCodes/test-image' };
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
      let callbackThrew = false;

      cloudinary.v2 = {
        uploader: {
          destroy: jest.fn((publicId, callback) => {
            try {
              const ret = callback({ message: 'Resource not found', http_code: 404 });
              if (ret && typeof ret.catch === 'function') ret.catch(() => { callbackThrew = true; });
            } catch (e) {
              callbackThrew = true;
            }
          })
        }
      };

      await destoryImage(req, res);
      await new Promise((resolve) => setImmediate(resolve));

      expect(callbackThrew).toBe(false);
      expect(res.status).toHaveBeenCalledWith(502);
      expect(res.json).toHaveBeenCalledWith({
        msg: 'Image service error during delete: Resource not found'
      });
      consoleError.mockRestore();
    });
  });

  describe('getAllUploads', () => {
    it('should retrieve all uploads successfully', async () => {
      const mockResult = {
        resources: [
          { public_id: 'HoseaCodes/image1', secure_url: 'https://example.com/image1.jpg' },
          { public_id: 'HoseaCodes/image2', secure_url: 'https://example.com/image2.jpg' }
        ],
        total_count: 2
      };

      // Controller calls cloudinary.v2.search.expression(...), not cloudinary.v2.search().expression(...)
      const mockSearchChain = {
        sort_by: jest.fn().mockReturnThis(),
        max_results: jest.fn().mockReturnThis(),
        execute: jest.fn().mockReturnValue(Promise.resolve(mockResult))
      };

      cloudinary.v2 = {
        search: {
          expression: jest.fn().mockReturnValue(mockSearchChain)
        }
      };

      await getAllUploads(req, res);

      // Wait for .then() chain to execute (not awaited in controller)
      await new Promise(resolve => setTimeout(resolve, 50));

      expect(cloudinary.v2.search.expression).toHaveBeenCalledWith('folder:HoseaCodes/*');
      expect(mockSearchChain.sort_by).toHaveBeenCalledWith('created_at', 'desc');
      expect(mockSearchChain.max_results).toHaveBeenCalledWith(30);
      
      expect(res.cookie).toHaveBeenCalledWith(
        'cloudinary-cache',
        '2upload',
        expect.any(Object)
      );
      expect(cache.set).toHaveBeenCalledWith(
        '2upload',
        expect.objectContaining({
          status: 'success',
          location: 'cache',
          result: mockResult
        })
      );
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'success',
          location: 'main',
          result: mockResult
        })
      );
    });


    it('should cache results with appropriate headers', async () => {
      const mockResult = {
        resources: [],
        total_count: 0
      };

      const mockSearchChain = {
        sort_by: jest.fn().mockReturnThis(),
        max_results: jest.fn().mockReturnThis(),
        execute: jest.fn().mockReturnValue(Promise.resolve(mockResult))
      };

      cloudinary.v2 = {
        search: {
          expression: jest.fn().mockReturnValue(mockSearchChain)
        }
      };

      await getAllUploads(req, res);

      // Wait for .then() chain to execute (not awaited in controller)
      await new Promise(resolve => setTimeout(resolve, 50));

      expect(res.cookie).toHaveBeenCalledWith(
        'cloudinary-cache',
        '0upload',
        expect.objectContaining({
          maxAge: 1000 * 60 * 60,
          httpOnly: true
        })
      );
    });
  });
});
