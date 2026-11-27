const Project = require('./project.model');
const User = require('../user/user.model');
const AuditLog = require('../audit/audit.model');
const Task = require('../task/task.model');
const { evaluateProjectInsights } = require('../ai/ai.service');
const { calculateHealth, getRecommendation } = require('../intelligence/intelligence.service');
const { clearCache } = require('../../middlewares/cache.middleware');
const {
  attachTaskStatsToProjects,
  getProjectTaskStats,
  recalculateProjectProgress,
} = require('./progress.service');
const { notifyUser, logActivity, emitToOrg } = require('../notification/notification.service');

// Helper function to log audit
const logAudit = async (action, userId, orgId, metadata) => {
  return logActivity({ action, userId, orgId, metadata });
};

// @desc    Get all projects for current organization
// @route   GET /api/projects
// @access  Private
exports.getProjects = async (req, res, next) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 10;
    const startIndex = (page - 1) * limit;

    // VERY IMPORTANT: Always filter by orgId from JWT
    const query = { orgId: req.user.orgId, isActive: true };

    const total = await Project.countDocuments(query);
    const projects = await Project.find(query)
      .lean()
      .sort({ createdAt: -1 })
      .skip(startIndex)
      .limit(limit)
      .populate('createdBy', 'name email')
      .populate('assignedMembers', 'name email role')
      .populate('completedBy', 'name email');

    const withStats = await attachTaskStatsToProjects(projects, req.user.orgId);

    const mappedProjects = withStats.map((p) => {
      const { healthScore, healthStatus } = calculateHealth(p);
      return {
        ...p,
        healthScore,
        healthStatus,
        recommendation: getRecommendation(p, healthScore),
      };
    });

    const responseData = {
      success: true,
      count: mappedProjects.length,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
      data: mappedProjects,
    };

    if (res.sendCached) {
      res.sendCached(responseData, 300);
    } else {
      res.status(200).json(responseData);
    }
  } catch (error) {
    next(error);
  }
};

// @desc    Get single project with task statistics
// @route   GET /api/projects/:id
// @access  Private
exports.getProjectById = async (req, res, next) => {
  try {
    const project = await Project.findOne({
      _id: req.params.id,
      orgId: req.user.orgId,
      isActive: true,
    })
      .lean()
      .populate('createdBy', 'name email')
      .populate('assignedMembers', 'name email role')
      .populate('completedBy', 'name email');

    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    const [enriched] = await attachTaskStatsToProjects([project], req.user.orgId);
    const { healthScore, healthStatus } = calculateHealth(enriched);

    res.status(200).json({
      success: true,
      data: {
        ...enriched,
        healthScore,
        healthStatus,
        recommendation: getRecommendation(enriched, healthScore),
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a project
// @route   POST /api/projects
// @access  Private (ORG_ADMIN only)
exports.createProject = async (req, res, next) => {
  try {
    const {
      title,
      description,
      priority,
      type,
      dueDate,
      githubIssueUrl,
      attachments,
      progressMode,
      assignedMembers,
    } = req.body;

    if (!title) {
      return res.status(400).json({ success: false, message: 'Please provide a title' });
    }

    // Check project limit for FREE plan
    const org = await require('../organization/organization.model').findById(req.user.orgId);
    if (org && org.subscriptionPlan === 'FREE') {
      const projectCount = await Project.countDocuments({ orgId: req.user.orgId, isActive: true });
      if (projectCount >= 5) {
        return res.status(403).json({
          success: false,
          message: 'Project limit reached. Please upgrade to PRO to create more projects.',
        });
      }
    }

    let validMemberIds = [];
    if (Array.isArray(assignedMembers) && assignedMembers.length > 0) {
      const validUsers = await User.find({
        _id: { $in: assignedMembers },
        orgId: req.user.orgId,
        isActive: true,
      }).select('_id').lean();
      validMemberIds = validUsers.map((u) => u._id);
    }

    const mode = ['AUTOMATIC', 'MANUAL'].includes(progressMode) ? progressMode : 'AUTOMATIC';

    const project = await Project.create({
      title,
      description,
      priority: priority || 'Medium',
      type: type || 'Feature',
      dueDate,
      githubIssueUrl,
      orgId: req.user.orgId,
      createdBy: req.user._id,
      assignedMembers: validMemberIds,
      progressMode: mode,
      progress: 0,
      manualProgress: 0,
      completionStatus: 'IN_PROGRESS',
      activityCount: 1,
      lastActivityAt: Date.now(),
      attachments: attachments || [],
    });

    await logAudit('CREATE_PROJECT', req.user._id, req.user.orgId, { projectId: project._id, title });
    await clearCache('analytics', req.user.orgId);
    await clearCache('projects', req.user.orgId);
    await clearCache('intelligence:risks', req.user.orgId);
    await clearCache('intelligence:efficiency', req.user.orgId);

    const populated = await Project.findById(project._id)
      .lean()
      .populate('createdBy', 'name email')
      .populate('assignedMembers', 'name email role');
    const [enriched] = await attachTaskStatsToProjects([populated], req.user.orgId);

    emitToOrg(req.user.orgId, 'PROJECT_CREATED', enriched);
    emitToOrg(req.user.orgId, 'intelligenceUpdated');

    res.status(201).json({
      success: true,
      data: enriched,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update a project
// @route   PUT /api/projects/:id
// @access  Private (ORG_ADMIN only)
exports.updateProject = async (req, res, next) => {
  try {
    const { title, description, attachments, priority, type, dueDate, githubIssueUrl, assignedMembers } = req.body;

    let project = await Project.findOne({ _id: req.params.id, orgId: req.user.orgId, isActive: true });

    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    project.title = title || project.title;
    project.description = description !== undefined ? description : project.description;
    project.attachments = attachments || project.attachments;
    if (priority) project.priority = priority;
    if (type) project.type = type;
    if (dueDate !== undefined) project.dueDate = dueDate || null;
    if (githubIssueUrl !== undefined) project.githubIssueUrl = githubIssueUrl;

    if (Array.isArray(assignedMembers)) {
      const validUsers = await User.find({
        _id: { $in: assignedMembers },
        orgId: req.user.orgId,
        isActive: true,
      }).select('_id').lean();
      project.assignedMembers = validUsers.map((u) => u._id);
    }

    project.activityCount = (project.activityCount || 0) + 1;
    project.lastActivityAt = Date.now();

    await project.save();

    await logAudit('UPDATE_PROJECT', req.user._id, req.user.orgId, { projectId: project._id });
    await clearCache('analytics', req.user.orgId);
    await clearCache('projects', req.user.orgId);
    await clearCache('intelligence:risks', req.user.orgId);
    await clearCache('intelligence:efficiency', req.user.orgId);

    const populated = await Project.findById(project._id)
      .lean()
      .populate('createdBy', 'name email')
      .populate('assignedMembers', 'name email role')
      .populate('completedBy', 'name email');
    const [enriched] = await attachTaskStatsToProjects([populated], req.user.orgId);

    emitToOrg(req.user.orgId, 'PROJECT_UPDATED', enriched);
    emitToOrg(req.user.orgId, 'intelligenceUpdated');

    res.status(200).json({
      success: true,
      data: enriched,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update a project status (Admin only; enforces final completion approval when tasks exist)
// @route   PATCH /api/projects/:id/status
// @access  Private (ORG_ADMIN only)
exports.updateProjectStatus = async (req, res, next) => {
  try {
    const { status } = req.body;

    if (!['TODO', 'IN_PROGRESS', 'DONE'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status' });
    }

    let project = await Project.findOne({ _id: req.params.id, orgId: req.user.orgId, isActive: true });

    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    const stats = await getProjectTaskStats(project._id, req.user.orgId);

    if (status === 'DONE') {
      if (stats.totalTasks > 0 && stats.completedTasks < stats.totalTasks) {
        return res.status(400).json({
          success: false,
          message: `Cannot mark project as Completed: ${stats.remainingTasks} of ${stats.totalTasks} assigned tasks have not been approved yet.`,
        });
      }
      if (stats.totalTasks > 0 && project.completionStatus !== 'COMPLETED') {
        return res.status(400).json({
          success: false,
          message: 'All tasks are approved. Please use Admin Final Project Completion Approval to confirm completion.',
        });
      }
      if (stats.totalTasks === 0) {
        project.completionStatus = 'COMPLETED';
        project.completedAt = new Date();
        project.completedBy = req.user._id;
      }
    } else if (project.completionStatus === 'COMPLETED') {
      // Re-opening a completed project
      project.completionStatus = stats.totalTasks > 0 && stats.completedTasks === stats.totalTasks
        ? 'READY_FOR_REVIEW'
        : 'IN_PROGRESS';
      project.completedAt = null;
      project.completedBy = null;
    }

    project.status = status;
    project.activityCount = (project.activityCount || 0) + 1;
    project.lastActivityAt = Date.now();
    await project.save();

    if (status === 'DONE' && project.githubIssueUrl) {
      await logAudit('GITHUB_ISSUE_CLOSED', req.user._id, req.user.orgId, { projectId: project._id, url: project.githubIssueUrl });
    }

    await logAudit('UPDATE_PROJECT_STATUS', req.user._id, req.user.orgId, { projectId: project._id, status });
    await clearCache('analytics', req.user.orgId);
    await clearCache('projects', req.user.orgId);
    await clearCache('intelligence:risks', req.user.orgId);
    await clearCache('intelligence:efficiency', req.user.orgId);

    const populated = await Project.findById(project._id)
      .lean()
      .populate('createdBy', 'name email')
      .populate('assignedMembers', 'name email role')
      .populate('completedBy', 'name email');
    const [enriched] = await attachTaskStatsToProjects([populated], req.user.orgId);

    emitToOrg(req.user.orgId, 'PROJECT_UPDATED', enriched);
    emitToOrg(req.user.orgId, 'intelligenceUpdated');

    res.status(200).json({
      success: true,
      data: enriched,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Switch progress tracking mode (AUTOMATIC vs MANUAL)
// @route   PATCH /api/projects/:id/progress-mode
// @access  Private (ORG_ADMIN only)
exports.updateProgressMode = async (req, res, next) => {
  try {
    const { progressMode } = req.body;
    if (!['AUTOMATIC', 'MANUAL'].includes(progressMode)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid progress mode. Must be AUTOMATIC or MANUAL.',
      });
    }

    const project = await Project.findOne({ _id: req.params.id, orgId: req.user.orgId, isActive: true });
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    const previousMode = project.progressMode;
    project.progressMode = progressMode;
    await project.save();

    const result = await recalculateProjectProgress(project._id, req.user.orgId, req.user._id);

    await logAudit('PROJECT_PROGRESS_MODE_CHANGED', req.user._id, req.user.orgId, {
      projectId: project._id,
      projectTitle: project.title,
      previousMode,
      progressMode,
      progress: result?.project?.progress,
    });

    res.status(200).json({
      success: true,
      data: result.project,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Manually update project progress (only when in MANUAL mode)
// @route   PATCH /api/projects/:id/progress
// @access  Private (ORG_ADMIN only)
exports.updateManualProgress = async (req, res, next) => {
  try {
    const rawProgress = Number(req.body.progress);
    if (Number.isNaN(rawProgress) || rawProgress < 0 || rawProgress > 100) {
      return res.status(400).json({
        success: false,
        message: 'Progress must be a number between 0 and 100.',
      });
    }

    const project = await Project.findOne({ _id: req.params.id, orgId: req.user.orgId, isActive: true });
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    if (project.progressMode !== 'MANUAL') {
      return res.status(400).json({
        success: false,
        message: 'Cannot manually edit progress while project is in AUTOMATIC mode. Switch to MANUAL mode first.',
      });
    }

    const previousProgress = project.progress || 0;
    const rounded = Math.round(rawProgress);

    project.manualProgress = rounded;
    project.progress = rounded;
    project.lastActivityAt = Date.now();
    project.activityCount = (project.activityCount || 0) + 1;
    await project.save();

    await logAudit('PROJECT_PROGRESS_UPDATED', req.user._id, req.user.orgId, {
      projectId: project._id,
      projectTitle: project.title,
      progressMode: 'MANUAL',
      previousProgress,
      progress: rounded,
    });

    await clearCache('analytics', req.user.orgId);
    await clearCache('projects', req.user.orgId);
    await clearCache('intelligence:risks', req.user.orgId);
    await clearCache('intelligence:efficiency', req.user.orgId);

    const populated = await Project.findById(project._id)
      .lean()
      .populate('createdBy', 'name email')
      .populate('assignedMembers', 'name email role')
      .populate('completedBy', 'name email');
    const [enriched] = await attachTaskStatsToProjects([populated], req.user.orgId);

    emitToOrg(req.user.orgId, 'PROJECT_UPDATED', enriched);
    emitToOrg(req.user.orgId, 'intelligenceUpdated');

    res.status(200).json({
      success: true,
      data: enriched,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Admin final project completion approval
// @route   POST /api/projects/:id/complete
// @access  Private (ORG_ADMIN only)
exports.approveProjectCompletion = async (req, res, next) => {
  try {
    const { completionNotes } = req.body || {};

    const project = await Project.findOne({ _id: req.params.id, orgId: req.user.orgId, isActive: true });
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    if (project.completionStatus === 'COMPLETED' && project.status === 'DONE') {
      return res.status(409).json({
        success: false,
        message: 'Project has already been confirmed as Completed.',
      });
    }

    const stats = await getProjectTaskStats(project._id, req.user.orgId);
    if (stats.totalTasks > 0 && stats.completedTasks < stats.totalTasks) {
      return res.status(400).json({
        success: false,
        message: `Cannot confirm project completion: ${stats.remainingTasks} of ${stats.totalTasks} tasks still require Admin approval.`,
      });
    }

    project.completionStatus = 'COMPLETED';
    project.status = 'DONE';
    project.completedAt = new Date();
    project.completedBy = req.user._id;
    project.completionNotes = completionNotes ? completionNotes.trim() : '';
    if (project.progressMode === 'AUTOMATIC' && stats.totalTasks > 0) {
      project.progress = 100;
    }
    project.lastActivityAt = Date.now();
    project.activityCount = (project.activityCount || 0) + 1;
    await project.save();

    await logAudit('PROJECT_COMPLETION_APPROVED', req.user._id, req.user.orgId, {
      projectId: project._id,
      projectTitle: project.title,
      totalTasks: stats.totalTasks,
      completedTasks: stats.completedTasks,
      completionNotes: project.completionNotes || undefined,
    });

    // Notify all members involved in tasks for this project
    const taskAssignees = await Task.distinct('assignedTo', {
      projectId: project._id,
      orgId: req.user.orgId,
      isActive: true,
    });
    const memberSet = new Set([
      ...taskAssignees.map((id) => id.toString()),
      ...(project.assignedMembers || []).map((id) => id.toString()),
    ]);
    memberSet.delete(req.user._id.toString());

    for (const memberId of memberSet) {
      await notifyUser({
        orgId: req.user.orgId,
        recipientId: memberId,
        actorId: req.user._id,
        type: 'PROJECT_COMPLETED',
        title: 'Project Completed',
        message: `${req.user.name} confirmed final completion for project "${project.title}".`,
        metadata: {
          projectId: project._id,
          projectTitle: project.title,
        },
      });
    }

    await clearCache('analytics', req.user.orgId);
    await clearCache('projects', req.user.orgId);
    await clearCache('intelligence:risks', req.user.orgId);
    await clearCache('intelligence:efficiency', req.user.orgId);

    const populated = await Project.findById(project._id)
      .lean()
      .populate('createdBy', 'name email')
      .populate('assignedMembers', 'name email role')
      .populate('completedBy', 'name email');
    const [enriched] = await attachTaskStatsToProjects([populated], req.user.orgId);

    emitToOrg(req.user.orgId, 'PROJECT_UPDATED', enriched);
    emitToOrg(req.user.orgId, 'intelligenceUpdated');

    res.status(200).json({
      success: true,
      data: enriched,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete a project (Soft Delete)
// @route   DELETE /api/projects/:id
// @access  Private (ORG_ADMIN only)
exports.deleteProject = async (req, res, next) => {
  try {
    const project = await Project.findOne({ _id: req.params.id, orgId: req.user.orgId, isActive: true });

    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    project.isActive = false;
    await project.save();

    await logAudit('DELETE_PROJECT', req.user._id, req.user.orgId, { projectId: project._id, title: project.title });
    await clearCache('analytics', req.user.orgId);
    await clearCache('projects', req.user.orgId);
    await clearCache('intelligence:risks', req.user.orgId);
    await clearCache('intelligence:efficiency', req.user.orgId);

    emitToOrg(req.user.orgId, 'PROJECT_DELETED', project._id);
    emitToOrg(req.user.orgId, 'intelligenceUpdated');

    res.status(200).json({
      success: true,
      data: {},
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get project insights
// @route   GET /api/projects/insights
// @access  Private
exports.getProjectInsights = async (req, res, next) => {
  try {
    const query = { orgId: req.user.orgId, isActive: true };
    if (req.query.status && req.query.status !== 'ALL') {
      query.status = req.query.status;
    }

    let sortObj = { createdAt: -1 };
    if (req.query.sortBy === 'oldest') {
      sortObj = { createdAt: 1 };
    }

    const projects = await Project.find(query)
      .lean()
      .sort(sortObj)
      .populate('createdBy', 'name email')
      .populate('assignedMembers', 'name email role')
      .populate('completedBy', 'name email');

    const withStats = await attachTaskStatsToProjects(projects, req.user.orgId);

    // Evaluate scores for all in-memory (0 DB Writes)
    let enrichedProjects = withStats.map((p) => evaluateProjectInsights(p));

    if (req.query.sortBy === 'health') {
      enrichedProjects.sort((a, b) => (b.activityScore || 0) - (a.activityScore || 0));
    } else if (req.query.sortBy === 'risk') {
      enrichedProjects.sort((a, b) => (b.riskScore || 0) - (a.riskScore || 0));
    }

    res.status(200).json({
      success: true,
      data: enrichedProjects,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Semantic search projects
// @route   GET /api/projects/search?q=
// @access  Private
exports.searchProjects = async (req, res, next) => {
  try {
    const { q } = req.query;
    if (!q) {
      return res.status(400).json({ success: false, message: 'Missing search query' });
    }

    const projects = await Project.find({
      orgId: req.user.orgId,
      isActive: true,
      $text: { $search: q },
    })
      .lean()
      .sort({ score: { $meta: 'textScore' } })
      .populate('createdBy', 'name email')
      .populate('assignedMembers', 'name email role');

    const withStats = await attachTaskStatsToProjects(projects, req.user.orgId);

    res.status(200).json({
      success: true,
      data: withStats,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get project history (Audit Logs)
// @route   GET /api/projects/:id/history
// @access  Private
exports.getProjectHistory = async (req, res, next) => {
  try {
    const project = await Project.findOne({ _id: req.params.id, orgId: req.user.orgId, isActive: true });

    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    const history = await AuditLog.find({
      orgId: req.user.orgId,
      'metadata.projectId': project._id,
    })
      .lean()
      .sort({ createdAt: -1 })
      .populate('userId', 'name email role');

    res.status(200).json({
      success: true,
      data: history,
    });
  } catch (error) {
    next(error);
  }
};
