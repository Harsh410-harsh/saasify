const express = require('express');
const {
  getTasks,
  getMyTasks,
  createTask,
  updateTask,
  updateTaskStatus,
  deleteTask,
} = require('./task.controller');
const { protect } = require('../../middlewares/auth.middleware');
const { requireRole } = require('../../middlewares/rbac.middleware');
const { orgRateLimiter } = require('../../middlewares/rateLimit.middleware');

const router = express.Router();

router.use(protect);
router.use(orgRateLimiter);

router.get('/', getTasks);
router.get('/my', getMyTasks);
router.post('/', requireRole('ORG_ADMIN'), createTask);
router.put('/:id', requireRole('ORG_ADMIN'), updateTask);
router.patch('/:id/status', updateTaskStatus);
router.delete('/:id', requireRole('ORG_ADMIN'), deleteTask);

module.exports = router;
