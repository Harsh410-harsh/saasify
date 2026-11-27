const Task = require('../task/task.model');
const Project = require('./project.model');
const { clearCache } = require('../../middlewares/cache.middleware');
const { notifyOrgAdmins, logActivity, emitToOrg } = require('../notification/notification.service');

/**
 * Computes task summary statistics for a single project or map of projects.
 */
exports.getProjectTaskStats = async (projectId, orgId) => {
  const tasks = await Task.find({ projectId, orgId, isActive: true }).select('status').lean();
  return summarizeTasks(tasks);
};

const summarizeTasks = (tasks) => {
  const totalTasks = tasks.length;
  let completedTasks = 0;
  let underReviewTasks = 0;
  let pendingTasks = 0;
  let inProgressTasks = 0;
  let rejectedTasks = 0;

  for (const t of tasks) {
    switch (t.status) {
      case 'COMPLETED':
        completedTasks += 1;
        break;
      case 'UNDER_REVIEW':
        underReviewTasks += 1;
        break;
      case 'IN_PROGRESS':
        inProgressTasks += 1;
        break;
      case 'REJECTED':
        rejectedTasks += 1;
        break;
      case 'PENDING':
      default:
        pendingTasks += 1;
        break;
    }
  }

  const remainingTasks = totalTasks - completedTasks;
  const automaticProgress = totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);

  return {
    totalTasks,
    completedTasks,
    underReviewTasks,
    pendingTasks: pendingTasks + inProgressTasks,
    awaitingSubmissionTasks: pendingTasks,
    inProgressTasks,
    rejectedTasks,
    remainingTasks,
    automaticProgress,
  };
};

exports.summarizeTasks = summarizeTasks;

/**
 * Batch-attaches task stats to an array of lean project objects.
 */
exports.attachTaskStatsToProjects = async (projects, orgId) => {
  if (!projects || projects.length === 0) return [];
  const projectIds = projects.map((p) => p._id);
  const allTasks = await Task.find({
    orgId,
    projectId: { $in: projectIds },
    isActive: true,
  }).select('projectId status').lean();

  const tasksByProject = new Map();
  for (const t of allTasks) {
    const pid = t.projectId.toString();
    if (!tasksByProject.has(pid)) tasksByProject.set(pid, []);
    tasksByProject.get(pid).push(t);
  }

  return projects.map((p) => {
    const stats = summarizeTasks(tasksByProject.get(p._id.toString()) || []);
    const effectiveProgress = p.progressMode === 'MANUAL'
      ? (typeof p.manualProgress === 'number' ? p.manualProgress : (p.progress || 0))
      : stats.automaticProgress;

    return {
      ...p,
      progress: effectiveProgress,
      taskStats: stats,
    };
  });
};

/**
 * Recalculates project progress and checks whether all tasks are approved
 * for Admin final completion verification.
 */
exports.recalculateProjectProgress = async (projectId, orgId, actorId = null) => {
  const project = await Project.findOne({ _id: projectId, orgId, isActive: true });
  if (!project) return null;

  const stats = await exports.getProjectTaskStats(projectId, orgId);
  const previousProgress = project.progress || 0;
  const previousCompletionStatus = project.completionStatus || 'IN_PROGRESS';

  if (project.progressMode === 'AUTOMATIC') {
    project.progress = stats.automaticProgress;
  } else {
    project.progress = typeof project.manualProgress === 'number' ? project.manualProgress : project.progress;
  }

  let becameReadyForReview = false;
  if (stats.totalTasks > 0 && stats.completedTasks === stats.totalTasks) {
    if (project.completionStatus === 'IN_PROGRESS') {
      project.completionStatus = 'READY_FOR_REVIEW';
      project.finalCompletionRequestedAt = new Date();
      becameReadyForReview = true;
    }
  } else if (stats.totalTasks > 0 && stats.completedTasks < stats.totalTasks) {
    // If a new unapproved task was added after completion or review readiness, revert completionStatus
    if (project.completionStatus !== 'IN_PROGRESS') {
      project.completionStatus = 'IN_PROGRESS';
      project.finalCompletionRequestedAt = null;
      if (project.status === 'DONE') {
        project.status = 'IN_PROGRESS';
        project.completedAt = null;
        project.completedBy = null;
      }
    }
  }

  project.lastActivityAt = Date.now();
  project.activityCount = (project.activityCount || 0) + 1;
  await project.save();

  if (project.progressMode === 'AUTOMATIC' && project.progress !== previousProgress && actorId) {
    await logActivity({
      action: 'PROJECT_PROGRESS_UPDATED',
      userId: actorId,
      orgId,
      metadata: {
        projectId: project._id,
        projectTitle: project.title,
        progressMode: 'AUTOMATIC',
        previousProgress,
        progress: project.progress,
        completedTasks: stats.completedTasks,
        totalTasks: stats.totalTasks,
      },
    });
  }

  if (becameReadyForReview) {
    if (actorId) {
      await logActivity({
        action: 'PROJECT_READY_FOR_COMPLETION',
        userId: actorId,
        orgId,
        metadata: {
          projectId: project._id,
          projectTitle: project.title,
          totalTasks: stats.totalTasks,
          completedTasks: stats.completedTasks,
        },
      });
    }

    await notifyOrgAdmins({
      orgId,
      actorId,
      type: 'PROJECT_READY_FOR_COMPLETION',
      title: 'Project Ready for Final Completion Review',
      message: `All ${stats.totalTasks} tasks for "${project.title}" are approved. Please review and confirm final project completion.`,
      metadata: {
        projectId: project._id,
        projectTitle: project.title,
        totalTasks: stats.totalTasks,
      },
    });
  }

  await Promise.all([
    clearCache('analytics', orgId),
    clearCache('projects', orgId),
    clearCache('intelligence:risks', orgId),
    clearCache('intelligence:efficiency', orgId),
  ]);

  const enriched = {
    ...project.toObject(),
    taskStats: stats,
  };

  emitToOrg(orgId, 'PROJECT_UPDATED', enriched);
  emitToOrg(orgId, 'intelligenceUpdated', { projectId: project._id });

  return { project: enriched, stats, becameReadyForReview, previousCompletionStatus };
};
