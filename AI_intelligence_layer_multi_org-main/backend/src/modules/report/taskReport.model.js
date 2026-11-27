const mongoose = require('mongoose');

const evidenceSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  url: { type: String, required: true, trim: true },
  mimeType: { type: String, default: '' },
  size: { type: Number, default: 0 },
  uploadedAt: { type: Date, default: Date.now },
}, { _id: true });

const taskReportSchema = new mongoose.Schema({
  taskId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Task',
    required: true,
    index: true,
  },
  projectId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Project',
    required: true,
    index: true,
  },
  orgId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Organization',
    required: true,
    index: true,
  },
  submittedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  workDescription: {
    type: String,
    required: [true, 'Work description is required'],
    trim: true,
    minlength: [5, 'Work description must be at least 5 characters'],
  },
  evidence: {
    type: [evidenceSchema],
    default: [],
  },
  status: {
    type: String,
    enum: ['PENDING_REVIEW', 'APPROVED', 'REJECTED'],
    default: 'PENDING_REVIEW',
    index: true,
  },
  adminFeedback: {
    type: String,
    trim: true,
    default: '',
  },
  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  reviewedAt: {
    type: Date,
    default: null,
  },
  submissionNumber: {
    type: Number,
    default: 1,
  },
  isResubmission: {
    type: Boolean,
    default: false,
  },
  previousReportId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'TaskReport',
    default: null,
  },
}, { timestamps: true });

taskReportSchema.index({ orgId: 1, status: 1, createdAt: -1 });
taskReportSchema.index({ taskId: 1, createdAt: -1 });

module.exports = mongoose.model('TaskReport', taskReportSchema);
