const Notification = require('./notification.model');
const AuditLog = require('../audit/audit.model');
const User = require('../user/user.model');
const socket = require('../../config/socket');

const emitToUser = (userId, event, payload) => {
  try {
    socket.getIo().to(`user:${userId.toString()}`).emit(event, payload);
  } catch (err) {
    // Socket may not be initialized in unit/integration tests
  }
};

const emitToOrg = (orgId, event, payload) => {
  try {
    socket.getIo().to(orgId.toString()).emit(event, payload);
  } catch (err) {
    // Socket may not be initialized in unit/integration tests
  }
};

/**
 * Create and broadcast a persistent notification to a single recipient.
 */
exports.notifyUser = async ({ orgId, recipientId, actorId = null, type, title, message, metadata = {} }) => {
  try {
    const notification = await Notification.create({
      orgId,
      recipientId,
      actorId,
      type,
      title,
      message,
      metadata,
    });
    emitToUser(recipientId, 'NOTIFICATION_CREATED', notification);
    return notification;
  } catch (err) {
    console.error('[Notification Error] notifyUser:', err.message);
    return null;
  }
};

/**
 * Create and broadcast notifications to all active ORG_ADMIN users in an organization.
 */
exports.notifyOrgAdmins = async ({ orgId, actorId = null, excludeUserId = null, type, title, message, metadata = {} }) => {
  try {
    const admins = await User.find({ orgId, role: 'ORG_ADMIN', isActive: true }).select('_id').lean();
    const targets = admins.filter((a) => !excludeUserId || a._id.toString() !== excludeUserId.toString());
    if (targets.length === 0) return [];

    const docs = targets.map((admin) => ({
      orgId,
      recipientId: admin._id,
      actorId,
      type,
      title,
      message,
      metadata,
    }));

    const created = await Notification.insertMany(docs);
    created.forEach((notification) => {
      emitToUser(notification.recipientId, 'NOTIFICATION_CREATED', notification);
    });
    return created;
  } catch (err) {
    console.error('[Notification Error] notifyOrgAdmins:', err.message);
    return [];
  }
};

/**
 * Persist an organization activity / audit event and broadcast it in real time.
 */
exports.logActivity = async ({ action, userId, orgId, metadata = {} }) => {
  try {
    const entry = await AuditLog.create({
      action,
      userId,
      orgId,
      metadata,
    });
    const populated = await AuditLog.findById(entry._id).populate('userId', 'name email role').lean();
    emitToOrg(orgId, 'ACTIVITY_CREATED', populated || entry);
    return populated || entry;
  } catch (err) {
    console.error('[Audit/Activity Error]:', err.message);
    return null;
  }
};

exports.emitToOrg = emitToOrg;
exports.emitToUser = emitToUser;
