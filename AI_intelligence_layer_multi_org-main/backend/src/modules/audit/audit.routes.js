const express = require('express');
const { getAuditLogs, getActivityHistory } = require('./audit.controller');
const { protect } = require('../../middlewares/auth.middleware');
const { requireRole } = require('../../middlewares/rbac.middleware');
const { orgRateLimiter } = require('../../middlewares/rateLimit.middleware');

const router = express.Router();

router.use(protect);
router.use(orgRateLimiter);

router.get('/activity', getActivityHistory);
router.get('/', requireRole('ORG_ADMIN'), getAuditLogs);

module.exports = router;
