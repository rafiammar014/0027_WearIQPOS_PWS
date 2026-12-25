const multer = require('multer');

const MAX_FILE_SIZE = 2 * 1024 * 1024; // 2 MB (aman di bawah limit payload Vercel 4.5 MB)
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const detectImageFormat = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }

  // WebP: RIFF....WEBP
  const riff = buffer.toString('ascii', 0, 4);
  const webp = buffer.toString('ascii', 8, 12);
  if (riff === 'RIFF' && webp === 'WEBP') {
    return { mime: 'image/webp', ext: 'webp' };
  }

  return null;
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      const err = new Error('Tipe file tidak didukung. Hanya JPEG, PNG, atau WebP yang diizinkan.');
      err.code = 'INVALID_IMAGE_TYPE';
      return cb(err);
    }
    return cb(null, true);
  },
});

const uploadSingleImage = (req, res, next) => {
  upload.single('image')(req, res, (err) => {
    if (!err) {
      return next();
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          message: 'Ukuran file gambar terlalu besar. Maksimal 2 MB.',
        });
      }
      if (err.code === 'LIMIT_UNEXPECTED_FILE') {
        return res.status(400).json({
          message: 'Field file tidak sesuai. Gunakan nama field "image".',
        });
      }
      return res.status(400).json({
        message: 'Gagal memproses file gambar yang diunggah.',
      });
    }

    if (err.code === 'INVALID_IMAGE_TYPE') {
      return res.status(400).json({
        message: err.message,
      });
    }

    console.error('[Upload] Error in uploadSingleImage:', err);
    return res.status(400).json({
      message: 'File gambar tidak valid.',
    });
  });
};

module.exports = {
  uploadSingleImage,
  detectImageFormat,
  MAX_FILE_SIZE,
  ALLOWED_MIME_TYPES,
};
