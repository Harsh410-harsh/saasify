const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  orgId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Organization',
    required: true,
    index: true,
  },
  recipientId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  actorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  type: {
    type: String,
    required: true,
    enum: [
      'TASK_ASSIGNED',
      'REPORT_SUBMITTED',
      'REPORT_SUBMITTED_CONFIRMATION',
      'EVIDENCE_UPLOADED',
      'REPORT_RESUBMITTED',
      'REPORT_APPROVED',
      'REPORT_REJECTED',
      'ADMIN_FEEDBACK_RECEIVED',
      'PROJECT_READY_FOR_COMPLETION',
      'PROJECT_COMPLETED',
      'PROJECT_PROGRESS_UPDATED',
      'PROJECT_CREATED',
      'PROJECT_UPDATED',
      'PROJECT_DELETED',
      'USER_INVITED',
    ],
  },
  title: {
    type: String,
    required: true,
    trim: true,
  },
  message: {
    type: String,
    required: true,
    trim: true,
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {},
  },
  read: {
    type: Boolean,
    default: false,
    index: true,
  },
  readAt: {
    type: Date,
    default: null,
  },
}, { timestamps: true });

notificationSchema.index({ orgId: 1, recipientId: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
