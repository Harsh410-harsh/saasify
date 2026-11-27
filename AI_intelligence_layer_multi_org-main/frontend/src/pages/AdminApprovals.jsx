import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  FileText,
  ExternalLink,
  Search,
  Award,
  MessageSquare,
  Eye,
  X,
  User,
} from 'lucide-react';
import api from '../services/api';
import { useSocket } from '../context/SocketContext';
import { toast } from 'sonner';

const resolveAssetUrl = (url) => {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  const base = api.defaults.baseURL?.replace(/\/api$/, '') || '';
  return `${base}${url}`;
};

const isImageFile = (item) => {
  if (item.mimeType && item.mimeType.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|gif)$/i.test(item.name || item.url || '');
};

const STATUS_BADGE = {
  PENDING_REVIEW: 'bg-amber-100 text-amber-800 border-amber-200',
  APPROVED: 'bg-green-100 text-green-700 border-green-200',
  REJECTED: 'bg-red-100 text-red-700 border-red-200',
};

const STATUS_LABEL = {
  PENDING_REVIEW: 'Pending Review',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

const AdminApprovals = () => {
  const socket = useSocket();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState('PENDING_REVIEW');
  const [searchTerm, setSearchTerm] = useState('');
  const [rejectingReport, setRejectingReport] = useState(null);
  const [rejectFeedback, setRejectFeedback] = useState('');
  const [approveNotes, setApproveNotes] = useState({});
  const [completionNotes, setCompletionNotes] = useState({});
  const [previewImage, setPreviewImage] = useState(null);

  const { data: reports = [], isLoading: loadingReports } = useQuery({
    queryKey: ['adminReports'],
    queryFn: async () => {
      const { data } = await api.get('/reports');
      return data.data || [];
    },
  });

  const { data: projects = [] } = useQuery({
    queryKey: ['projects', '', false, 'ALL', 'newest'],
    queryFn: async () => {
      const { data } = await api.get('/projects/insights?status=ALL&sortBy=newest');
      return data.data || [];
    },
  });

  useEffect(() => {
    if (!socket) return;
    const refresh = () => {
      queryClient.invalidateQueries(['adminReports']);
      queryClient.invalidateQueries(['projects']);
      queryClient.invalidateQueries(['dashboardStats']);
    };
    socket.on('REPORT_SUBMITTED', refresh);
    socket.on('REPORT_REVIEWED', refresh);
    socket.on('PROJECT_UPDATED', refresh);
    return () => {
      socket.off('REPORT_SUBMITTED', refresh);
      socket.off('REPORT_REVIEWED', refresh);
      socket.off('PROJECT_UPDATED', refresh);
    };
  }, [socket, queryClient]);

  const approveMutation = useMutation({
    mutationFn: ({ id, adminFeedback }) => api.patch(`/reports/${id}/approve`, { adminFeedback }),
    onSuccess: (res) => {
      queryClient.invalidateQueries(['adminReports']);
      queryClient.invalidateQueries(['projects']);
      queryClient.invalidateQueries(['dashboardStats']);
      const progress = res.data?.projectProgress;
      toast.success(
        typeof progress === 'number'
          ? `Report approved! Project progress is now ${progress}%.`
          : 'Task report approved!'
      );
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Approval failed'),
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, adminFeedback }) => api.patch(`/reports/${id}/reject`, { adminFeedback }),
    onSuccess: () => {
      queryClient.invalidateQueries(['adminReports']);
      queryClient.invalidateQueries(['projects']);
      setRejectingReport(null);
      setRejectFeedback('');
      toast.success('Report rejected and feedback sent to member');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Rejection failed'),
  });

  const completeProjectMutation = useMutation({
    mutationFn: ({ projectId, notes }) =>
      api.post(`/projects/${projectId}/complete`, { completionNotes: notes }),
    onSuccess: () => {
      queryClient.invalidateQueries(['projects']);
      queryClient.invalidateQueries(['dashboardStats']);
      toast.success('Project final completion confirmed!');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to finalize project'),
  });

  const readyProjects = projects.filter((p) => p.completionStatus === 'READY_FOR_REVIEW');

  const counts = {
    ALL: reports.length,
    PENDING_REVIEW: reports.filter((r) => r.status === 'PENDING_REVIEW').length,
    APPROVED: reports.filter((r) => r.status === 'APPROVED').length,
    REJECTED: reports.filter((r) => r.status === 'REJECTED').length,
  };

  const filteredReports = reports.filter((r) => {
    const matchStatus = statusFilter === 'ALL' || r.status === statusFilter;
    const q = searchTerm.trim().toLowerCase();
    const matchSearch =
      !q ||
      r.submittedBy?.name?.toLowerCase().includes(q) ||
      r.taskId?.title?.toLowerCase().includes(q) ||
      r.projectId?.title?.toLowerCase().includes(q) ||
      r.workDescription?.toLowerCase().includes(q);
    return matchStatus && matchSearch;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <ShieldCheck className="w-6 h-6 text-indigo-600" />
          Admin Task Approval Dashboard
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          Verify member task completion reports, inspect uploaded evidence, and confirm final project completion.
        </p>
      </div>

      {/* Final Project Completion Review Queue */}
      {readyProjects.length > 0 && (
        <div className="bg-gradient-to-r from-purple-50 via-indigo-50 to-blue-50 border border-indigo-200 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-purple-100 rounded-xl">
                <Award className="w-5 h-5 text-purple-700" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-gray-900">
                  Projects Ready for Final Completion Approval ({readyProjects.length})
                </h2>
                <p className="text-xs text-gray-600">
                  All assigned tasks are approved. Confirm below to transition project status to Completed.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {readyProjects.map((proj) => (
              <div key={proj._id} className="bg-white rounded-xl p-4 border border-indigo-100 shadow-sm space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-gray-900">{proj.title}</h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {proj.taskStats?.completedTasks || 0} / {proj.taskStats?.totalTasks || 0} tasks approved • Progress: {proj.progress}%
                    </p>
                  </div>
                  <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-purple-100 text-purple-700">
                    Ready for Review
                  </span>
                </div>
                <input
                  type="text"
                  placeholder="Optional final completion notes..."
                  value={completionNotes[proj._id] || ''}
                  onChange={(e) =>
                    setCompletionNotes((prev) => ({ ...prev, [proj._id]: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-xs border border-gray-200 rounded-lg focus:ring-indigo-500 focus:border-indigo-500"
                />
                <button
                  onClick={() =>
                    completeProjectMutation.mutate({
                      projectId: proj._id,
                      notes: completionNotes[proj._id] || '',
                    })
                  }
                  disabled={completeProjectMutation.isPending}
                  className="w-full py-2 px-4 text-xs font-bold text-white bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 rounded-xl shadow-sm transition-all flex items-center justify-center gap-1.5"
                >
                  <Award className="w-4 h-4" /> Confirm Final Project Completion
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap gap-2">
          {['PENDING_REVIEW', 'ALL', 'APPROVED', 'REJECTED'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                statusFilter === st
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
              }`}
            >
              {st === 'ALL' ? 'All Reports' : STATUS_LABEL[st]} ({counts[st]})
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search member, task, project..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-gray-200 rounded-xl bg-gray-50 focus:bg-white focus:ring-indigo-500 focus:border-indigo-500"
          />
        </div>
      </div>

      {/* Reports List */}
      <div className="space-y-4">
        {loadingReports ? (
          <div className="bg-white rounded-2xl p-10 text-center text-gray-500 animate-pulse border border-gray-100">
            Loading task completion reports...
          </div>
        ) : filteredReports.length === 0 ? (
          <div className="bg-white rounded-2xl p-12 text-center border border-gray-100 shadow-sm">
            <Clock className="w-10 h-10 text-gray-300 mx-auto mb-3" />
            <h3 className="text-lg font-semibold text-gray-900">No reports in this view</h3>
            <p className="text-sm text-gray-500 mt-1">
              {statusFilter === 'PENDING_REVIEW'
                ? 'All submitted task completion reports have been reviewed.'
                : 'No matching reports found.'}
            </p>
          </div>
        ) : (
          filteredReports.map((report) => (
            <div
              key={report._id}
              className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4 hover:shadow-md transition-shadow"
            >
              {/* Header */}
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center flex-shrink-0">
                    {report.submittedBy?.name?.charAt(0).toUpperCase() || <User className="w-5 h-5" />}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-gray-900">
                        {report.taskId?.title || 'Task'}
                      </h3>
                      <span
                        className={`px-2.5 py-0.5 text-xs font-semibold rounded-full border ${
                          STATUS_BADGE[report.status] || STATUS_BADGE.PENDING_REVIEW
                        }`}
                      >
                        {STATUS_LABEL[report.status] || report.status}
                      </span>
                      {report.isResubmission && (
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-purple-100 text-purple-700 rounded-full">
                          Resubmission #{report.submissionNumber}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-500 mt-1">
                      Submitted by <span className="font-semibold text-gray-800">{report.submittedBy?.name}</span> ({report.submittedBy?.email})
                      {' • '}Project: <span className="font-semibold text-indigo-700">{report.projectId?.title}</span>
                      {' • '}Submitted {new Date(report.createdAt).toLocaleString()}
                    </p>
                  </div>
                </div>

                {report.taskId?.priority && (
                  <span className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-gray-100 text-gray-700 self-start">
                    Priority: {report.taskId.priority}
                  </span>
                )}
              </div>

              {/* Work Description */}
              <div className="bg-gray-50 rounded-xl p-4 border border-gray-100">
                <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">
                  Completed Work Description
                </p>
                <p className="text-sm text-gray-800 whitespace-pre-wrap">{report.workDescription}</p>
              </div>

              {/* Supporting Evidence */}
              <div>
                <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                  Supporting Evidence ({report.evidence?.length || 0})
                </p>
                {!report.evidence || report.evidence.length === 0 ? (
                  <p className="text-xs text-gray-400 italic">No supporting files attached.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {report.evidence.map((ev, idx) => (
                      <div
                        key={idx}
                        className="border border-gray-200 rounded-xl p-2.5 bg-white flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {isImageFile(ev) ? (
                            <button
                              type="button"
                              onClick={() => setPreviewImage(ev)}
                              className="relative group flex-shrink-0"
                              title="Preview screenshot"
                            >
                              <img
                                src={resolveAssetUrl(ev.url)}
                                alt={ev.name}
                                className="w-12 h-12 rounded-lg object-cover border border-gray-200"
                              />
                              <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 rounded-lg flex items-center justify-center transition-opacity">
                                <Eye className="w-4 h-4 text-white" />
                              </span>
                            </button>
                          ) : (
                            <div className="w-12 h-12 rounded-lg bg-indigo-50 flex items-center justify-center flex-shrink-0">
                              <FileText className="w-5 h-5 text-indigo-600" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-gray-800 truncate">{ev.name}</p>
                            <a
                              href={resolveAssetUrl(ev.url)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] text-indigo-600 hover:underline inline-flex items-center gap-1 mt-0.5"
                            >
                              Open file <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Admin Actions or Review Summary */}
              {report.status === 'PENDING_REVIEW' ? (
                <div className="pt-3 border-t border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <input
                    type="text"
                    placeholder="Optional approval note..."
                    value={approveNotes[report._id] || ''}
                    onChange={(e) =>
                      setApproveNotes((prev) => ({ ...prev, [report._id]: e.target.value }))
                    }
                    className="flex-1 px-3 py-2 text-xs border border-gray-200 rounded-xl focus:ring-indigo-500 focus:border-indigo-500"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setRejectingReport(report);
                        setRejectFeedback('');
                      }}
                      className="px-4 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl hover:bg-red-100 flex items-center gap-1.5"
                    >
                      <XCircle className="w-4 h-4" /> Reject with Feedback
                    </button>
                    <button
                      onClick={() =>
                        approveMutation.mutate({
                          id: report._id,
                          adminFeedback: approveNotes[report._id] || '',
                        })
                      }
                      disabled={approveMutation.isPending}
                      className="px-4 py-2 text-xs font-semibold text-white bg-green-600 hover:bg-green-700 rounded-xl shadow-sm flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" /> Approve Task
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  className={`p-3.5 rounded-xl border text-xs flex items-start justify-between gap-3 ${
                    report.status === 'APPROVED'
                      ? 'bg-green-50 border-green-200 text-green-900'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <MessageSquare className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold">
                        {report.status === 'APPROVED' ? 'Approved' : 'Rejected'} by {report.reviewedBy?.name || 'Admin'}
                      </span>
                      {report.reviewedAt && ` on ${new Date(report.reviewedAt).toLocaleString()}`}
                      {report.adminFeedback && (
                        <p className="mt-1 font-medium">Feedback: "{report.adminFeedback}"</p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Reject Feedback Modal */}
      {rejectingReport && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-4 bg-gray-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-gray-900">Reject Task Completion Report</h3>
              <button
                onClick={() => setRejectingReport(null)}
                className="p-1.5 text-gray-400 hover:text-gray-600 rounded-full"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!rejectFeedback || rejectFeedback.trim().length < 3) {
                  toast.error('Please provide clear feedback explaining why the report was rejected.');
                  return;
                }
                rejectMutation.mutate({
                  id: rejectingReport._id,
                  adminFeedback: rejectFeedback.trim(),
                });
              }}
              className="p-6 space-y-4"
            >
              <p className="text-xs text-gray-600">
                Task: <span className="font-semibold text-gray-900">{rejectingReport.taskId?.title}</span>
                {' • '}Member: <span className="font-semibold text-gray-900">{rejectingReport.submittedBy?.name}</span>
              </p>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                  Rejection Feedback <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={4}
                  required
                  value={rejectFeedback}
                  onChange={(e) => setRejectFeedback(e.target.value)}
                  placeholder="Explain what needs to be fixed or what evidence is missing so the member can resubmit..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-red-500 focus:border-red-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRejectingReport(null)}
                  className="px-4 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-300 rounded-xl hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={rejectMutation.isPending}
                  className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl disabled:opacity-50"
                >
                  {rejectMutation.isPending ? 'Rejecting...' : 'Confirm Rejection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Evidence Image Lightbox */}
      {previewImage && (
        <div
          onClick={() => setPreviewImage(null)}
          className="fixed inset-0 z-[260] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl overflow-hidden max-w-3xl w-full shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
              <span className="text-sm font-semibold text-gray-800 truncate">{previewImage.name}</span>
              <button
                onClick={() => setPreviewImage(null)}
                className="p-1.5 text-gray-400 hover:text-gray-700 rounded-full"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-gray-900 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img
                src={resolveAssetUrl(previewImage.url)}
                alt={previewImage.name}
                className="max-w-full max-h-[70vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminApprovals;
