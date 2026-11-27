const express = require('express');
const {
  getProjects,
  getProjectById,
  createProject,
  updateProject,
  deleteProject,
  getProjectInsights,
  searchProjects,
  updateProjectStatus,
  updateProgressMode,
  updateManualProgress,
  approveProjectCompletion,
  getProjectHistory,
} = require('./project.controller');
const { protect } = require('../../middlewares/auth.middleware');
const { requireRole } = require('../../middlewares/rbac.middleware');
const { orgRateLimiter } = require('../../middlewares/rateLimit.middleware');
const { checkCache } = require('../../middlewares/cache.middleware');

const router = express.Router();

router.use(protect);
router.use(orgRateLimiter);

router.route('/')
  .get(checkCache('projects'), getProjects)
  .post(requireRole('ORG_ADMIN'), createProject);

router.route('/search').get(searchProjects);
router.route('/insights').get(getProjectInsights);

router.route('/:id/history').get(getProjectHistory);
router.route('/:id/status').patch(requireRole('ORG_ADMIN'), updateProjectStatus);
router.route('/:id/progress-mode').patch(requireRole('ORG_ADMIN'), updateProgressMode);
router.route('/:id/progress').patch(requireRole('ORG_ADMIN'), updateManualProgress);
router.route('/:id/complete').post(requireRole('ORG_ADMIN'), approveProjectCompletion);

router.route('/:id')
  .get(getProjectById)
  .put(requireRole('ORG_ADMIN'), updateProject)
  .delete(requireRole('ORG_ADMIN'), deleteProject);

module.exports = router;
