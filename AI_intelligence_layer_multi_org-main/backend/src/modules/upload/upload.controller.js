const path = require('path');
const { uploadFileStream } = require('../../config/gcs');

// Allowed safe MIME types and extensions (explicitly blocks executables, scripts, HTML, SVG)
const ALLOWED_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.gif',
  '.pdf', '.txt', '.csv', '.md', '.doc', '.docx',
]);

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const BLOCKED_EXTENSIONS = new Set([
  '.exe', '.bat', '.cmd', '.sh', '.ps1', '.msi', '.dll', '.js', '.mjs', '.cjs',
  '.html', '.htm', '.svg', '.php', '.py', '.rb', '.pl', '.jar', '.vbs',
]);

/**
 * Basic magic-byte signature verification for binary image & PDF uploads
 * so disguised executables/scripts renamed to .png or .pdf are rejected.
 */
function hasValidMagicBytes(buffer, ext) {
  if (!buffer || buffer.length < 4) return ext === '.txt' || ext === '.csv' || ext === '.md';
  if (ext === '.png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (ext === '.gif') {
    return buffer.subarray(0, 3).toString('ascii') === 'GIF';
  }
  if (ext === '.webp') {
    return buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (ext === '.pdf') {
    return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  }
  return true;
}

function validateUploadedFile(file) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();

  if (BLOCKED_EXTENSIONS.has(ext) || !ALLOWED_EXTENSIONS.has(ext)) {
    return `Unsafe or unsupported file extension (${ext || 'unknown'}). Allowed: PNG, JPG, WEBP, GIF, PDF, TXT, CSV, MD, DOC, DOCX.`;
  }

  if (!ALLOWED_MIME_TYPES.has(mime)) {
    return `Unsupported file MIME type (${mime || 'unknown'}).`;
  }

  if (!hasValidMagicBytes(file.buffer, ext)) {
    return `File content does not match the declared ${ext} file type.`;
  }

  return null;
}

exports.validateUploadedFile = validateUploadedFile;

// @desc    Upload a single file (project attachment or single evidence)
// @route   POST /api/upload
// @access  Private
exports.postUpload = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded. Please upload a file.' });
    }

    const validationError = validateUploadedFile(req.file);
    if (validationError) {
      return res.status(400).json({ success: false, message: validationError });
    }

    const result = await uploadFileStream(req.file.buffer, req.file.originalname, req.file.mimetype);

    res.status(200).json({
      success: true,
      message: 'File uploaded successfully',
      data: {
        name: result.name,
        url: result.url,
        mimeType: req.file.mimetype,
        size: req.file.size,
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Upload multiple evidence files for task reports
// @route   POST /api/upload/evidence
// @access  Private
exports.postUploadEvidence = async (req, res, next) => {
  try {
    const files = req.files || [];
    if (files.length === 0) {
      return res.status(400).json({ success: false, message: 'Please select at least one evidence file.' });
    }

    for (const file of files) {
      const validationError = validateUploadedFile(file);
      if (validationError) {
        return res.status(400).json({ success: false, message: `${file.originalname}: ${validationError}` });
      }
    }

    const uploaded = [];
    for (const file of files) {
      const result = await uploadFileStream(file.buffer, file.originalname, file.mimetype);
      uploaded.push({
        name: result.name,
        url: result.url,
        mimeType: file.mimetype,
        size: file.size,
      });
    }

    res.status(200).json({
      success: true,
      message: `${uploaded.length} evidence file(s) uploaded successfully`,
      data: uploaded,
    });
  } catch (error) {
    next(error);
  }
};
