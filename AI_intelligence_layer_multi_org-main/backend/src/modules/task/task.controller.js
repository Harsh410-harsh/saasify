const Task = require('./task.model');
const Project = require('../project/project.model');
const User = require('../user/user.model');
const { recalculateProjectProgress } = require('../project/progress.service');
const { notifyUser, logActivity, emitToOrg } = require('../notification/notification.service');

// @desc    Get tasks (optionally filtered by projectId, status, or assigned to current user)
// @route   GET /api/tasks
// @access  Private
exports.getTasks = async (req, res, next) => {
  try {
    const query = { orgId: req.user.orgId, isActive: true };

    if (req.query.projectId) {
      query.projectId = req.query.projectId;
    }
    if (req.query.status && req.query.status !== 'ALL') {
      query.status = req.query.status;
    }

    // If Member requests "mine=true" or if Member filters by assignedTo, restrict to self
    if (req.user.role !== 'ORG_ADMIN') {
      if (req.query.mine === 'true' || !req.query.projectId) {
        query.assignedTo = req.user._id;
      }
    } else if (req.query.assignedTo) {
      query.assignedTo = req.query.assignedTo;
    }

    const tasks = await Task.find(query)
      .sort({ createdAt: -1 })
      .populate('assignedTo', 'name email role')
      .populate('assignedBy', 'name email')
      .populate('approvedBy', 'name email')
      .populate('projectId', 'title status progress progressMode completionStatus')
      .populate('latestReportId')
      .lean();

    res.status(200).json({
      success: true,
      count: tasks.length,
      data: tasks,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get tasks assigned to the currently authenticated user
// @route   GET /api/tasks/my
// @access  Private
exports.getMyTasks = async (req, res, next) => {
  try {
    const query = {
      orgId: req.user.orgId,
      assignedTo: req.user._id,
      isActive: true,
    };

    if (req.query.status && req.query.status !== 'ALL') {
      query.status = req.query.status;
    }

    const tasks = await Task.find(query)
      .sort({ createdAt: -1 })
      .populate('assignedTo', 'name email role')
      .populate('assignedBy', 'name email')
      .populate('projectId', 'title status progress progressMode completionStatus')
      .populate('latestReportId')
      .lean();

    res.status(200).json({
      success: true,
      count: tasks.length,
      data: tasks,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create & assign a new task under a project
// @route   POST /api/tasks
// @access  Private (ORG_ADMIN only)
exports.createTask = async (req, res, next) => {
  try {
    const { projectId, title, description, assignedTo, priority, dueDate } = req.body;

    if (!projectId || !title || !assignedTo) {
      return res.status(400).json({
        success: false,
        message: 'Project, task title, and assigned member are required',
      });
    }

    const [project, assignee] = await Promise.all([
      Project.findOne({ _id: projectId, orgId: req.user.orgId, isActive: true }),
      User.findOne({ _id: assignedTo, orgId: req.user.orgId, isActive: true }),
    ]);

    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found in your organization' });
    }
    if (!assignee) {
      return res.status(404).json({ success: false, message: 'Assigned user not found in your organization' });
    }

    const task = await Task.create({
      title: title.trim(),
      description: description ? description.trim() : '',
      projectId: project._id,
      orgId: req.user.orgId,
      assignedTo: assignee._id,
      assignedBy: req.user._id,
      priority: priority || 'Medium',
      dueDate: dueDate || undefined,
      status: 'PENDING',
    });

    // Ensure assigned member is tracked on project.assignedMembers
    if (!project.assignedMembers.some((id) => id.toString() === assignee._id.toString())) {
      project.assignedMembers.push(assignee._id);
      await project.save();
    }

    await recalculateProjectProgress(project._id, req.user.orgId, req.user._id);

    await logActivity({
      action: 'TASK_ASSIGNED',
      userId: req.user._id,
      orgId: req.user.orgId,
      metadata: {
        projectId: project._id,
        projectTitle: project.title,
        taskId: task._id,
        taskTitle: task.title,
        assignedTo: assignee._id,
        assignedToName: assignee.name,
      },
    });

    await notifyUser({
      orgId: req.user.orgId,
      recipientId: assignee._id,
      actorId: req.user._id,
      type: 'TASK_ASSIGNED',
      title: 'New Task Assigned',
      message: `${req.user.name} assigned you the task "${task.title}" in "${project.title}".`,
      metadata: {
        projectId: project._id,
        projectTitle: project.title,
        taskId: task._id,
        taskTitle: task.title,
      },
    });

    const populated = await Task.findById(task._id)
      .populate('assignedTo', 'name email role')
      .populate('assignedBy', 'name email')
      .populate('projectId', 'title status progress progressMode completionStatus')
      .lean();

    emitToOrg(req.user.orgId, 'TASK_CREATED', populated);

    res.status(201).json({
      success: true,
      data: populated,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update task details (Admin only)
// @route   PUT /api/tasks/:id
// @access  Private (ORG_ADMIN only)
exports.updateTask = async (req, res, next) => {
  try {
    const { title, description, priority, dueDate, assignedTo } = req.body;

    const task = await Task.findOne({ _id: req.params.id, orgId: req.user.orgId, isActive: true });
    if (!task) {
      return res.status(404).json({ success: false, message: 'Task not found' });
    }

    if (assignedTo && assignedTo.toString() !== task.assignedTo.toString()) {
      const assignee = await User.findOne({ _id: assignedTo, orgId: req.user.orgId, isActive: true });
      if (!assignee) {
        return res.status(404).json({ success: false, message: 'Assigned user not found in your organization' });
      }
      task.assignedTo = assignee._id;
    }

    if (title) task.title = title.trim();
    if (description !== undefined) task.description = description.trim();
    if (priority) task.priority = priority;
    if (dueDate !== undefined) task.dueDate = dueDate || null;

    await task.save();

    const populated = await Task.findById(task._id)
      .populate('assignedTo', 'name email role')
      .populate('assignedBy', 'name email')
      .populate('projectId', 'title status progress progressMode completionStatus')
      .populate('latestReportId')
      .lean();

    emitToOrg(req.user.orgId, 'TASK_UPDATED', populated);

    res.status(200).json({ success: true, data: populated });
  } catch (error) {
    next(error);
  }
};

// @desc    Update task working status (Members cannot mark COMPLETED without Admin approval)
// @route   PATCH /api/tasks/:id/status
// @access  Private
exports.updateTaskStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    const task = await Task.findOne({ _id: req.params.id, orgId: req.user.orgId, isActive: true });

    if (!task) {
      return res.status(404).json({ success: false, message: 'Task not found' });
    }

    // Strict RBAC: Members can never mark tasks COMPLETED or UNDER_REVIEW directly
    if (req.user.role !== 'ORG_ADMIN') {
      if (task.assignedTo.toString() !== req.user._id.toString()) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: You can only update tasks assigned to you.',
        });
      }

      if (status === 'COMPLETED') {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: Members cannot mark a task as completed without Admin approval. Submit a completion report instead.',
        });
      }

      if (!['PENDING', 'IN_PROGRESS'].includes(status)) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: Members can only set task status to PENDING or IN_PROGRESS.',
        });
      }

      if (task.status === 'COMPLETED' || task.status === 'UNDER_REVIEW') {
        return res.status(400).json({
          success: false,
          message: `Cannot change status while task is ${task.status.replace('_', ' ')}.`,
        });
      }
    } else {
      // Even Admin should approve tasks via the report approval workflow rather than bypassing it
      if (status === 'COMPLETED') {
        return res.status(400).json({
          success: false,
          message: 'Tasks must be completed through the Admin Task Report Approval workflow.',
        });
      }
      if (!['PENDING', 'IN_PROGRESS'].includes(status)) {
        return res.status(400).json({ success: false, message: 'Invalid status transition' });
      }
    }

    task.status = status;
    await task.save();

    await recalculateProjectProgress(task.projectId, req.user.orgId, req.user._id);

    const populated = await Task.findById(task._id)
      .populate('assignedTo', 'name email role')
      .populate('assignedBy', 'name email')
      .populate('projectId', 'title status progress progressMode completionStatus')
      .populate('latestReportId')
      .lean();

    emitToOrg(req.user.orgId, 'TASK_UPDATED', populated);

    res.status(200).json({ success: true, data: populated });
  } catch (error) {
    next(error);
  }
};

// @desc    Soft-delete a task (Admin only)
// @route   DELETE /api/tasks/:id
// @access  Private (ORG_ADMIN only)
exports.deleteTask = async (req, res, next) => {
  try {
    const task = await Task.findOne({ _id: req.params.id, orgId: req.user.orgId, isActive: true });
    if (!task) {
      return res.status(404).json({ success: false, message: 'Task not found' });
    }

    task.isActive = false;
    await task.save();

    await recalculateProjectProgress(task.projectId, req.user.orgId, req.user._id);

    await logActivity({
      action: 'TASK_DELETED',
      userId: req.user._id,
      orgId: req.user.orgId,
      metadata: {
        projectId: task.projectId,
        taskId: task._id,
        taskTitle: task.title,
      },
    });

    emitToOrg(req.user.orgId, 'TASK_DELETED', { taskId: task._id, projectId: task.projectId });

    res.status(200).json({ success: true, data: {} });
  } catch (error) {
    next(error);
  }
};
