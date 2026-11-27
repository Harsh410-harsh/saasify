const TaskReport = require('./taskReport.model');
const Task = require('../task/task.model');
const Project = require('../project/project.model');
const { recalculateProjectProgress } = require('../project/progress.service');
const { notifyUser, notifyOrgAdmins, logActivity, emitToOrg } = require('../notification/notification.service');

const normalizeEvidence = (evidence = []) => {
  if (!Array.isArray(evidence)) return [];
  return evidence
    .filter((item) => item && typeof item.url === 'string' && typeof item.name === 'string')
    .filter((item) => item.url.startsWith('/uploads/') || item.url.startsWith('https://storage.googleapis.com/'))
    .map((item) => ({
      name: item.name.trim(),
      url: item.url.trim(),
      mimeType: item.mimeType || '',
      size: Number(item.size) || 0,
      uploadedAt: item.uploadedAt ? new Date(item.uploadedAt) : new Date(),
    }));
};

// Internal shared submission/resubmission handler
const submitReportCore = async ({ task, project, user, workDescription, evidence, previousReport = null }) => {
  const sanitizedEvidence = normalizeEvidence(evidence);
  const priorReportsCount = await TaskReport.countDocuments({
    taskId: task._id,
    orgId: user.orgId,
  });

  const isResubmission = Boolean(previousReport) || priorReportsCount > 0;
  const submissionNumber = priorReportsCount + 1;

  const report = await TaskReport.create({
    taskId: task._id,
    projectId: project._id,
    orgId: user.orgId,
    submittedBy: user._id,
    workDescription: workDescription.trim(),
    evidence: sanitizedEvidence,
    status: 'PENDING_REVIEW',
    submissionNumber,
    isResubmission,
    previousReportId: previousReport ? previousReport._id : null,
  });

  task.status = 'UNDER_REVIEW';
  task.latestReportId = report._id;
  await task.save();

  await recalculateProjectProgress(project._id, user.orgId, user._id);

  // Activity logging
  await logActivity({
    action: isResubmission ? 'TASK_REPORT_RESUBMITTED' : 'TASK_REPORT_SUBMITTED',
    userId: user._id,
    orgId: user.orgId,
    metadata: {
      projectId: project._id,
      projectTitle: project.title,
      taskId: task._id,
      taskTitle: task.title,
      reportId: report._id,
      submissionNumber,
      evidenceCount: sanitizedEvidence.length,
    },
  });

  if (sanitizedEvidence.length > 0) {
    await logActivity({
      action: 'EVIDENCE_UPLOADED',
      userId: user._id,
      orgId: user.orgId,
      metadata: {
        projectId: project._id,
        projectTitle: project.title,
        taskId: task._id,
        taskTitle: task.title,
        reportId: report._id,
        files: sanitizedEvidence.map((e) => e.name),
      },
    });
  }

  // Admin notifications
  await notifyOrgAdmins({
    orgId: user.orgId,
    actorId: user._id,
    excludeUserId: user._id,
    type: isResubmission ? 'REPORT_RESUBMITTED' : 'REPORT_SUBMITTED',
    title: isResubmission ? 'Task Report Resubmitted' : 'New Task Completion Report',
    message: isResubmission
      ? `${user.name} resubmitted a completion report for "${task.title}" (${project.title}).`
      : `${user.name} submitted a completion report for "${task.title}" (${project.title}).`,
    metadata: {
      projectId: project._id,
      projectTitle: project.title,
      taskId: task._id,
      taskTitle: task.title,
      reportId: report._id,
    },
  });

  if (sanitizedEvidence.length > 0) {
    await notifyOrgAdmins({
      orgId: user.orgId,
      actorId: user._id,
      excludeUserId: user._id,
      type: 'EVIDENCE_UPLOADED',
      title: 'New Evidence Uploaded',
      message: `${user.name} uploaded ${sanitizedEvidence.length} supporting evidence file(s) for "${task.title}".`,
      metadata: {
        projectId: project._id,
        taskId: task._id,
        reportId: report._id,
        evidenceCount: sanitizedEvidence.length,
      },
    });
  }

  // Member confirmation notification
  await notifyUser({
    orgId: user.orgId,
    recipientId: user._id,
    actorId: user._id,
    type: 'REPORT_SUBMITTED_CONFIRMATION',
    title: 'Report Successfully Submitted',
    message: `Your completion report for "${task.title}" was submitted and is awaiting Admin review.`,
    metadata: {
      projectId: project._id,
      taskId: task._id,
      reportId: report._id,
    },
  });

  const populated = await TaskReport.findById(report._id)
    .populate('submittedBy', 'name email role')
    .populate('projectId', 'title status progress progressMode completionStatus')
    .populate('taskId', 'title description status priority dueDate')
    .populate('reviewedBy', 'name email')
    .lean();

  emitToOrg(user.orgId, 'REPORT_SUBMITTED', populated);
  emitToOrg(user.orgId, 'TASK_UPDATED', { _id: task._id, projectId: project._id, status: task.status });

  return populated;
};

// @desc    Submit a task completion report
// @route   POST /api/reports
// @access  Private (Assigned user only)
exports.submitTaskReport = async (req, res, next) => {
  try {
    const { taskId, workDescription, evidence } = req.body;

    if (!taskId || !workDescription || workDescription.trim().length < 5) {
      return res.status(400).json({
        success: false,
        message: 'Task ID and a work description (at least 5 characters) are required.',
      });
    }

    const task = await Task.findOne({ _id: taskId, orgId: req.user.orgId, isActive: true });
    if (!task) {
      return res.status(404).json({ success: false, message: 'Task not found in your organization.' });
    }

    // Strict RBAC: Only the assigned user can submit a completion report for this task
    if (task.assignedTo.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You can only submit completion reports for tasks assigned to you.',
      });
    }

    if (task.status === 'COMPLETED') {
      return res.status(400).json({
        success: false,
        message: 'This task has already been approved and marked as completed.',
      });
    }

    // Prevent duplicate pending reports for the same task
    const existingPending = await TaskReport.findOne({
      taskId: task._id,
      orgId: req.user.orgId,
      status: 'PENDING_REVIEW',
    });
    if (existingPending) {
      return res.status(409).json({
        success: false,
        message: 'A completion report for this task is already pending Admin review.',
      });
    }

    const project = await Project.findOne({ _id: task.projectId, orgId: req.user.orgId, isActive: true });
    if (!project) {
      return res.status(404).json({ success: false, message: 'Parent project not found.' });
    }

    const lastRejected = await TaskReport.findOne({
      taskId: task._id,
      orgId: req.user.orgId,
      status: 'REJECTED',
    }).sort({ createdAt: -1 });

    const populated = await submitReportCore({
      task,
      project,
      user: req.user,
      workDescription,
      evidence,
      previousReport: lastRejected,
    });

    res.status(201).json({
      success: true,
      data: populated,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Resubmit a rejected task completion report
// @route   POST /api/reports/:id/resubmit
// @access  Private (Report owner only)
exports.resubmitTaskReport = async (req, res, next) => {
  try {
    const { workDescription, evidence } = req.body;
    if (!workDescription || workDescription.trim().length < 5) {
      return res.status(400).json({
        success: false,
        message: 'Please provide an updated work description (at least 5 characters).',
      });
    }

    const previousReport = await TaskReport.findOne({
      _id: req.params.id,
      orgId: req.user.orgId,
    });
    if (!previousReport) {
      return res.status(404).json({ success: false, message: 'Report not found.' });
    }

    if (previousReport.submittedBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You can only resubmit your own reports.',
      });
    }

    if (previousReport.status !== 'REJECTED') {
      return res.status(400).json({
        success: false,
        message: 'Only rejected reports can be resubmitted.',
      });
    }

    const task = await Task.findOne({ _id: previousReport.taskId, orgId: req.user.orgId, isActive: true });
    if (!task) {
      return res.status(404).json({ success: false, message: 'Task not found.' });
    }
    if (task.assignedTo.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Task is no longer assigned to you.',
      });
    }
    if (task.status === 'COMPLETED') {
      return res.status(400).json({ success: false, message: 'Task is already completed.' });
    }

    const existingPending = await TaskReport.findOne({
      taskId: task._id,
      orgId: req.user.orgId,
      status: 'PENDING_REVIEW',
    });
    if (existingPending) {
      return res.status(409).json({
        success: false,
        message: 'A completion report for this task is already pending Admin review.',
      });
    }

    const project = await Project.findOne({ _id: task.projectId, orgId: req.user.orgId, isActive: true });
    if (!project) {
      return res.status(404).json({ success: false, message: 'Parent project not found.' });
    }

    const populated = await submitReportCore({
      task,
      project,
      user: req.user,
      workDescription,
      evidence,
      previousReport,
    });

    res.status(201).json({
      success: true,
      data: populated,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    List task reports (Admins see all org reports; Members see only their own)
// @route   GET /api/reports
// @access  Private
exports.getReports = async (req, res, next) => {
  try {
    const query = { orgId: req.user.orgId };

    if (req.user.role !== 'ORG_ADMIN') {
      query.submittedBy = req.user._id;
    } else if (req.query.submittedBy) {
      query.submittedBy = req.query.submittedBy;
    }

    if (req.query.status && req.query.status !== 'ALL') {
      query.status = req.query.status;
    }
    if (req.query.projectId) {
      query.projectId = req.query.projectId;
    }
    if (req.query.taskId) {
      query.taskId = req.query.taskId;
    }

    const reports = await TaskReport.find(query)
      .sort({ createdAt: -1 })
      .populate('submittedBy', 'name email role')
      .populate('projectId', 'title status progress progressMode completionStatus')
      .populate('taskId', 'title description status priority dueDate')
      .populate('reviewedBy', 'name email')
      .lean();

    res.status(200).json({
      success: true,
      count: reports.length,
      data: reports,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single task report details
// @route   GET /api/reports/:id
// @access  Private
exports.getReportById = async (req, res, next) => {
  try {
    const report = await TaskReport.findOne({ _id: req.params.id, orgId: req.user.orgId })
      .populate('submittedBy', 'name email role')
      .populate('projectId', 'title status progress progressMode completionStatus')
      .populate('taskId', 'title description status priority dueDate')
      .populate('reviewedBy', 'name email')
      .lean();

    if (!report) {
      return res.status(404).json({ success: false, message: 'Report not found.' });
    }

    if (req.user.role !== 'ORG_ADMIN' && report.submittedBy._id.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Forbidden: Access denied.' });
    }

    res.status(200).json({ success: true, data: report });
  } catch (error) {
    next(error);
  }
};

// @desc    Approve a task completion report (Admin only)
// @route   PATCH /api/reports/:id/approve
// @access  Private (ORG_ADMIN only)
exports.approveReport = async (req, res, next) => {
  try {
    const { adminFeedback } = req.body || {};

    // Verify existing report before atomic update to return accurate error messages
    const existing = await TaskReport.findOne({ _id: req.params.id, orgId: req.user.orgId });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Task report not found.' });
    }

    if (existing.submittedBy.toString() === req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You cannot approve your own task completion report.',
      });
    }

    if (existing.status !== 'PENDING_REVIEW') {
      return res.status(409).json({
        success: false,
        message: `Duplicate approval prevented: report has already been ${existing.status.toLowerCase()}.`,
      });
    }

    // Atomic state transition prevents race-condition duplicate approvals
    const report = await TaskReport.findOneAndUpdate(
      { _id: req.params.id, orgId: req.user.orgId, status: 'PENDING_REVIEW' },
      {
        $set: {
          status: 'APPROVED',
          adminFeedback: adminFeedback ? adminFeedback.trim() : '',
          reviewedBy: req.user._id,
          reviewedAt: new Date(),
        },
      },
      { new: true }
    );

    if (!report) {
      return res.status(409).json({
        success: false,
        message: 'Report was already reviewed by another process.',
      });
    }

    const task = await Task.findOneAndUpdate(
      { _id: report.taskId, orgId: req.user.orgId },
      {
        $set: {
          status: 'COMPLETED',
          approvedBy: req.user._id,
          approvedAt: new Date(),
          latestReportId: report._id,
        },
      },
      { new: true }
    );

    const progressResult = await recalculateProjectProgress(report.projectId, req.user.orgId, req.user._id);

    await logActivity({
      action: 'TASK_REPORT_APPROVED',
      userId: req.user._id,
      orgId: req.user.orgId,
      metadata: {
        projectId: report.projectId,
        projectTitle: progressResult?.project?.title,
        taskId: report.taskId,
        taskTitle: task?.title,
        reportId: report._id,
        submittedBy: report.submittedBy,
        adminFeedback: report.adminFeedback || undefined,
      },
    });

    await notifyUser({
      orgId: req.user.orgId,
      recipientId: report.submittedBy,
      actorId: req.user._id,
      type: 'REPORT_APPROVED',
      title: 'Task Report Approved',
      message: `Your completion report for "${task?.title || 'Task'}" was approved by ${req.user.name}.`,
      metadata: {
        projectId: report.projectId,
        taskId: report.taskId,
        reportId: report._id,
        feedback: report.adminFeedback || '',
      },
    });

    if (report.adminFeedback) {
      await notifyUser({
        orgId: req.user.orgId,
        recipientId: report.submittedBy,
        actorId: req.user._id,
        type: 'ADMIN_FEEDBACK_RECEIVED',
        title: 'Admin Feedback Received',
        message: `Feedback from ${req.user.name} on "${task?.title || 'Task'}": ${report.adminFeedback}`,
        metadata: {
          projectId: report.projectId,
          taskId: report.taskId,
          reportId: report._id,
          feedback: report.adminFeedback,
        },
      });
    }

    const populated = await TaskReport.findById(report._id)
      .populate('submittedBy', 'name email role')
      .populate('projectId', 'title status progress progressMode completionStatus')
      .populate('taskId', 'title description status priority dueDate')
      .populate('reviewedBy', 'name email')
      .lean();

    emitToOrg(req.user.orgId, 'REPORT_REVIEWED', populated);
    if (task) emitToOrg(req.user.orgId, 'TASK_UPDATED', task);

    res.status(200).json({
      success: true,
      data: populated,
      projectProgress: progressResult?.project?.progress,
      taskStats: progressResult?.stats,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Reject a task completion report with Admin feedback (Admin only)
// @route   PATCH /api/reports/:id/reject
// @access  Private (ORG_ADMIN only)
exports.rejectReport = async (req, res, next) => {
  try {
    const { adminFeedback } = req.body || {};

    if (!adminFeedback || adminFeedback.trim().length < 3) {
      return res.status(400).json({
        success: false,
        message: 'Feedback is required when rejecting a task completion report.',
      });
    }

    const existing = await TaskReport.findOne({ _id: req.params.id, orgId: req.user.orgId });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Task report not found.' });
    }

    if (existing.status !== 'PENDING_REVIEW') {
      return res.status(409).json({
        success: false,
        message: `Report has already been ${existing.status.toLowerCase()}.`,
      });
    }

    const report = await TaskReport.findOneAndUpdate(
      { _id: req.params.id, orgId: req.user.orgId, status: 'PENDING_REVIEW' },
      {
        $set: {
          status: 'REJECTED',
          adminFeedback: adminFeedback.trim(),
          reviewedBy: req.user._id,
          reviewedAt: new Date(),
        },
      },
      { new: true }
    );

    if (!report) {
      return res.status(409).json({
        success: false,
        message: 'Report was already reviewed by another process.',
      });
    }

    const task = await Task.findOneAndUpdate(
      { _id: report.taskId, orgId: req.user.orgId },
      {
        $set: {
          status: 'REJECTED',
          latestReportId: report._id,
        },
      },
      { new: true }
    );

    const progressResult = await recalculateProjectProgress(report.projectId, req.user.orgId, req.user._id);

    await logActivity({
      action: 'TASK_REPORT_REJECTED',
      userId: req.user._id,
      orgId: req.user.orgId,
      metadata: {
        projectId: report.projectId,
        projectTitle: progressResult?.project?.title,
        taskId: report.taskId,
        taskTitle: task?.title,
        reportId: report._id,
        submittedBy: report.submittedBy,
        feedback: report.adminFeedback,
      },
    });

    await notifyUser({
      orgId: req.user.orgId,
      recipientId: report.submittedBy,
      actorId: req.user._id,
      type: 'REPORT_REJECTED',
      title: 'Task Report Rejected',
      message: `Your report for "${task?.title || 'Task'}" was rejected by ${req.user.name}. You can update and resubmit.`,
      metadata: {
        projectId: report.projectId,
        taskId: report.taskId,
        reportId: report._id,
        feedback: report.adminFeedback,
      },
    });

    await notifyUser({
      orgId: req.user.orgId,
      recipientId: report.submittedBy,
      actorId: req.user._id,
      type: 'ADMIN_FEEDBACK_RECEIVED',
      title: 'Admin Feedback Received',
      message: `Feedback on "${task?.title || 'Task'}": ${report.adminFeedback}`,
      metadata: {
        projectId: report.projectId,
        taskId: report.taskId,
        reportId: report._id,
        feedback: report.adminFeedback,
      },
    });

    const populated = await TaskReport.findById(report._id)
      .populate('submittedBy', 'name email role')
      .populate('projectId', 'title status progress progressMode completionStatus')
      .populate('taskId', 'title description status priority dueDate')
      .populate('reviewedBy', 'name email')
      .lean();

    emitToOrg(req.user.orgId, 'REPORT_REVIEWED', populated);
    if (task) emitToOrg(req.user.orgId, 'TASK_UPDATED', task);

    res.status(200).json({
      success: true,
      data: populated,
      projectProgress: progressResult?.project?.progress,
      taskStats: progressResult?.stats,
    });
  } catch (error) {
    next(error);
  }
};
