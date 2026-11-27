const express = require('express');
const multer = require('multer');
const path = require('path');
const { postUpload, postUploadEvidence } = require('./upload.controller');
const { protect } = require('../../middlewares/auth.middleware');

const router = express.Router();

const ALLOWED_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.gif',
  '.pdf', '.txt', '.csv', '.md', '.doc', '.docx',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit per file
    files: 5,
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      const err = new Error(`Unsafe or unsupported file type (${ext || 'unknown'}). Allowed: PNG, JPG, WEBP, GIF, PDF, TXT, CSV, MD, DOC, DOCX.`);
      err.status = 400;
      return cb(err, false);
    }
    cb(null, true);
  },
});

const handleMulter = (middleware) => (req, res, next) => {
  middleware(req, res, (err) => {
    if (err) {
      return res.status(err.status || 400).json({
        success: false,
        message: err.message || 'File upload failed',
      });
    }
    next();
  });
};

router.post('/', protect, handleMulter(upload.single('file')), postUpload);
router.post('/evidence', protect, handleMulter(upload.array('files', 5)), postUploadEvidence);

module.exports = router;
