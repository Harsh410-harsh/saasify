const express = require('express');
const {
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  clearNotifications,
} = require('./notification.controller');
const { protect } = require('../../middlewares/auth.middleware');
const { orgRateLimiter } = require('../../middlewares/rateLimit.middleware');

const router = express.Router();

router.use(protect);
router.use(orgRateLimiter);

router.get('/', getNotifications);
router.patch('/read-all', markAllNotificationsRead);
router.patch('/:id/read', markNotificationRead);
router.delete('/', clearNotifications);

module.exports = router;
