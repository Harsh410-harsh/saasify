const express = require('express');
const {
  submitTaskReport,
  resubmitTaskReport,
  getReports,
  getReportById,
  approveReport,
  rejectReport,
} = require('./taskReport.controller');
const { protect } = require('../../middlewares/auth.middleware');
const { requireRole } = require('../../middlewares/rbac.middleware');
const { orgRateLimiter } = require('../../middlewares/rateLimit.middleware');

const router = express.Router();

router.use(protect);
router.use(orgRateLimiter);

router.get('/', getReports);
router.get('/:id', getReportById);
router.post('/', submitTaskReport);
router.post('/:id/resubmit', resubmitTaskReport);
router.patch('/:id/approve', requireRole('ORG_ADMIN'), approveReport);
router.patch('/:id/reject', requireRole('ORG_ADMIN'), rejectReport);

module.exports = router;
