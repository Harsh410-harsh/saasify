const AuditLog = require('./audit.model');

// @desc    Get audit logs for the organization (Admin compliance view)
// @route   GET /api/audit
// @access  Private (ORG_ADMIN only)
exports.getAuditLogs = async (req, res, next) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 20;
    const startIndex = (page - 1) * limit;

    const query = { orgId: req.user.orgId };

    const total = await AuditLog.countDocuments(query);
    const logs = await AuditLog.find(query)
      .sort({ createdAt: -1 })
      .skip(startIndex)
      .limit(limit)
      .populate('userId', 'name email role')
      .lean();

    res.status(200).json({
      success: true,
      count: logs.length,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
      data: logs,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get organization activity history (task submissions, approvals, rejections, progress changes, completions)
// @route   GET /api/audit/activity
// @access  Private (All org members)
exports.getActivityHistory = async (req, res, next) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 30, 100);
    const query = { orgId: req.user.orgId };

    if (req.query.projectId) {
      query['metadata.projectId'] = req.query.projectId;
    }

    const logs = await AuditLog.find(query)
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('userId', 'name email role')
      .lean();

    res.status(200).json({
      success: true,
      count: logs.length,
      data: logs,
    });
  } catch (error) {
    next(error);
  }
};
