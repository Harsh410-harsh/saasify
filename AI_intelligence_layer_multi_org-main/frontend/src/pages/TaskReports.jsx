import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ClipboardCheck,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  FileText,
  Upload,
  Play,
  RefreshCw,
  ExternalLink,
  Calendar,
  FolderKanban,
} from 'lucide-react';
import api from '../services/api';
import { useSocket } from '../context/SocketContext';
import { toast } from 'sonner';
import TaskReportModal from '../components/TaskReportModal';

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

const STATUS_BADGES = {
  PENDING: 'bg-gray-100 text-gray-700 border-gray-200',
  IN_PROGRESS: 'bg-blue-100 text-blue-700 border-blue-200',
  UNDER_REVIEW: 'bg-amber-100 text-amber-800 border-amber-200',
  COMPLETED: 'bg-green-100 text-green-700 border-green-200',
  REJECTED: 'bg-red-100 text-red-700 border-red-200',
};

const REPORT_STATUS_BADGES = {
  PENDING_REVIEW: { label: 'Pending Review', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  APPROVED: { label: 'Approved', cls: 'bg-green-100 text-green-700 border-green-200' },
  REJECTED: { label: 'Rejected', cls: 'bg-red-100 text-red-700 border-red-200' },
};

const TaskReports = () => {
  const socket = useSocket();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [activeTab, setActiveTab] = useState('tasks');
  const [selectedTaskForReport, setSelectedTaskForReport] = useState(null);

  const { data: tasks = [], isLoading: loadingTasks } = useQuery({
    queryKey: ['myTasks'],
    queryFn: async () => {
      const { data } = await api.get('/tasks/my');
      return data.data || [];
    },
  });

  const { data: reports = [], isLoading: loadingReports } = useQuery({
    queryKey: ['myReports'],
    queryFn: async () => {
      const { data } = await api.get('/reports');
      return data.data || [];
    },
  });

  useEffect(() => {
    if (!socket) return;
    const refresh = () => {
      queryClient.invalidateQueries(['myTasks']);
      queryClient.invalidateQueries(['myReports']);
    };
    socket.on('TASK_CREATED', refresh);
    socket.on('TASK_UPDATED', refresh);
    socket.on('TASK_DELETED', refresh);
    socket.on('REPORT_REVIEWED', refresh);
    socket.on('PROJECT_UPDATED', refresh);
    return () => {
      socket.off('TASK_CREATED', refresh);
      socket.off('TASK_UPDATED', refresh);
      socket.off('TASK_DELETED', refresh);
      socket.off('REPORT_REVIEWED', refresh);
      socket.off('PROJECT_UPDATED', refresh);
    };
  }, [socket, queryClient]);

  const startTaskMutation = useMutation({
    mutationFn: (taskId) => api.patch(`/tasks/${taskId}/status`, { status: 'IN_PROGRESS' }),
    onSuccess: () => {
      queryClient.invalidateQueries(['myTasks']);
      toast.success('Task marked as In Progress');
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to update task status'),
  });

  const counts = {
    total: tasks.length,
    pending: tasks.filter((t) => t.status === 'PENDING' || t.status === 'IN_PROGRESS').length,
    underReview: tasks.filter((t) => t.status === 'UNDER_REVIEW').length,
    completed: tasks.filter((t) => t.status === 'COMPLETED').length,
    rejected: tasks.filter((t) => t.status === 'REJECTED').length,
  };

  const filteredTasks = tasks.filter((t) => (statusFilter === 'ALL' ? true : t.status === statusFilter));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <ClipboardCheck className="w-6 h-6 text-indigo-600" />
            My Tasks & Completion Reports
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            View assigned tasks, upload supporting evidence, and submit completion reports for Admin approval.
          </p>
        </div>

        <div className="flex bg-white border border-gray-200 rounded-xl p-1 shadow-sm self-start">
          <button
            onClick={() => setActiveTab('tasks')}
            className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
              activeTab === 'tasks' ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-gray-50'
            }`}
          >
            Assigned Tasks ({tasks.length})
          </button>
          <button
            onClick={() => setActiveTab('reports')}
            className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
              activeTab === 'reports' ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-gray-50'
            }`}
          >
            Submitted Reports ({reports.length})
          </button>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-xs font-medium text-gray-500">Assigned Tasks</p>
          <p className="text-2xl font-bold text-gray-900 mt-1">{counts.total}</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-xs font-medium text-gray-500">Active / Remaining</p>
          <p className="text-2xl font-bold text-blue-600 mt-1">{counts.pending}</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-xs font-medium text-gray-500">Under Review</p>
          <p className="text-2xl font-bold text-amber-600 mt-1">{counts.underReview}</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-xs font-medium text-gray-500">Approved Completed</p>
          <p className="text-2xl font-bold text-green-600 mt-1">{counts.completed}</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-xs font-medium text-gray-500">Rejected (Resubmit)</p>
          <p className="text-2xl font-bold text-red-600 mt-1">{counts.rejected}</p>
        </div>
      </div>

      {activeTab === 'tasks' ? (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3 bg-gray-50/50">
            <h2 className="text-base font-bold text-gray-900">Assigned Tasks</h2>
            <div className="flex flex-wrap gap-2">
              {['ALL', 'PENDING', 'IN_PROGRESS', 'UNDER_REVIEW', 'REJECTED', 'COMPLETED'].map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                    statusFilter === st
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  {st === 'ALL' ? 'All' : st.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          {loadingTasks ? (
            <div className="p-8 text-center text-gray-500 animate-pulse">Loading assigned tasks...</div>
          ) : filteredTasks.length === 0 ? (
            <div className="p-12 text-center">
              <ClipboardCheck className="w-10 h-10 text-gray-300 mx-auto mb-3" />
              <h3 className="text-base font-semibold text-gray-900">No tasks found</h3>
              <p className="text-sm text-gray-500 mt-1">
                {statusFilter === 'ALL'
                  ? 'You have no assigned tasks yet. Tasks assigned by an Admin will appear here.'
                  : `No tasks currently in "${statusFilter.replace('_', ' ')}" state.`}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {filteredTasks.map((task) => {
                const canSubmit = ['PENDING', 'IN_PROGRESS', 'REJECTED'].includes(task.status);
                const isRejected = task.status === 'REJECTED';
                const feedback = task.latestReportId?.adminFeedback;

                return (
                  <div key={task._id} className="p-6 hover:bg-gray-50/50 transition-colors">
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                      <div className="space-y-2 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-gray-900">{task.title}</h3>
                          <span className={`px-2.5 py-0.5 text-xs font-semibold rounded-full border ${STATUS_BADGES[task.status] || STATUS_BADGES.PENDING}`}>
                            {task.status.replace('_', ' ')}
                          </span>
                          <span className="px-2 py-0.5 text-xs font-medium rounded bg-indigo-50 text-indigo-700 border border-indigo-100">
                            {task.priority}
                          </span>
                        </div>

                        {task.description && (
                          <p className="text-sm text-gray-600">{task.description}</p>
                        )}

                        <div className="flex flex-wrap items-center gap-4 text-xs text-gray-500 pt-1">
                          <span className="flex items-center gap-1 font-medium text-gray-700">
                            <FolderKanban className="w-3.5 h-3.5 text-indigo-500" />
                            {task.projectId?.title || 'Project'}
                            {typeof task.projectId?.progress === 'number' && (
                              <span className="ml-1 text-indigo-600 font-semibold">({task.projectId.progress}%)</span>
                            )}
                          </span>
                          {task.dueDate && (
                            <span className="flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5" />
                              Due {new Date(task.dueDate).toLocaleDateString()}
                            </span>
                          )}
                          <span>Assigned by {task.assignedBy?.name || 'Admin'}</span>
                        </div>

                        {isRejected && feedback && (
                          <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2.5">
                            <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                            <div className="text-xs text-red-800">
                              <span className="font-bold">Admin Rejection Feedback:</span> {feedback}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 lg:flex-shrink-0">
                        {task.status === 'PENDING' && (
                          <button
                            onClick={() => startTaskMutation.mutate(task._id)}
                            disabled={startTaskMutation.isPending}
                            className="px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-xl hover:bg-blue-100 flex items-center gap-1.5"
                          >
                            <Play className="w-3.5 h-3.5" /> Start Task
                          </button>
                        )}

                        {canSubmit && (
                          <button
                            onClick={() => setSelectedTaskForReport(task)}
                            className={`px-4 py-2 text-xs font-semibold text-white rounded-xl shadow-sm flex items-center gap-1.5 ${
                              isRejected ? 'bg-red-600 hover:bg-red-700' : 'bg-indigo-600 hover:bg-indigo-700'
                            }`}
                          >
                            {isRejected ? <RefreshCw className="w-3.5 h-3.5" /> : <Upload className="w-3.5 h-3.5" />}
                            {isRejected ? 'Resubmit Report' : 'Submit Completion Report'}
                          </button>
                        )}

                        {task.status === 'UNDER_REVIEW' && (
                          <span className="px-3.5 py-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5" /> Pending Admin Verification
                          </span>
                        )}

                        {task.status === 'COMPLETED' && (
                          <span className="px-3.5 py-2 text-xs font-semibold text-green-700 bg-green-50 border border-green-200 rounded-xl flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approved
                            {task.approvedAt && ` • ${new Date(task.approvedAt).toLocaleDateString()}`}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-100 bg-gray-50/50">
            <h2 className="text-base font-bold text-gray-900">My Task Completion Reports</h2>
          </div>

          {loadingReports ? (
            <div className="p-8 text-center text-gray-500 animate-pulse">Loading submitted reports...</div>
          ) : reports.length === 0 ? (
            <div className="p-12 text-center">
              <FileText className="w-10 h-10 text-gray-300 mx-auto mb-3" />
              <h3 className="text-base font-semibold text-gray-900">No completion reports submitted yet</h3>
              <p className="text-sm text-gray-500 mt-1">
                Submit a report from your Assigned Tasks tab when you finish a task.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {reports.map((report) => {
                const badge = REPORT_STATUS_BADGES[report.status] || REPORT_STATUS_BADGES.PENDING_REVIEW;
                return (
                  <div key={report._id} className="p-6 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-gray-900">
                            {report.taskId?.title || 'Task'}
                          </h3>
                          <span className={`px-2.5 py-0.5 text-xs font-semibold rounded-full border ${badge.cls}`}>
                            {badge.label}
                          </span>
                          {report.isResubmission && (
                            <span className="px-2 py-0.5 text-[11px] font-semibold bg-purple-100 text-purple-700 rounded-full">
                              Resubmission #{report.submissionNumber}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gray-500 mt-1">
                          Project: <span className="font-medium text-gray-700">{report.projectId?.title || 'Project'}</span>
                          {' • '}Submitted {new Date(report.createdAt).toLocaleString()}
                        </p>
                      </div>

                      {report.status === 'REJECTED' && report.taskId && report.taskId.status === 'REJECTED' && (
                        <button
                          onClick={() =>
                            setSelectedTaskForReport({
                              ...report.taskId,
                              projectId: report.projectId,
                              latestReportId: report,
                            })
                          }
                          className="px-3.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl flex items-center gap-1.5"
                        >
                          <RefreshCw className="w-3.5 h-3.5" /> Resubmit Report
                        </button>
                      )}
                    </div>

                    <div className="bg-gray-50 p-3.5 rounded-xl border border-gray-100 text-sm text-gray-700 whitespace-pre-wrap">
                      {report.workDescription}
                    </div>

                    {report.evidence && report.evidence.length > 0 && (
                      <div className="flex flex-wrap gap-2.5">
                        {report.evidence.map((ev, i) => (
                          <a
                            key={i}
                            href={resolveAssetUrl(ev.url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-2 px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-medium text-gray-700 hover:border-indigo-300 hover:text-indigo-700 transition-colors"
                          >
                            {isImageFile(ev) ? (
                              <img
                                src={resolveAssetUrl(ev.url)}
                                alt={ev.name}
                                className="w-6 h-6 rounded object-cover"
                              />
                            ) : (
                              <FileText className="w-4 h-4 text-indigo-500" />
                            )}
                            <span className="max-w-[160px] truncate">{ev.name}</span>
                            <ExternalLink className="w-3 h-3 text-gray-400" />
                          </a>
                        ))}
                      </div>
                    )}

                    {report.adminFeedback && (
                      <div
                        className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                          report.status === 'REJECTED'
                            ? 'bg-red-50 border-red-200 text-red-800'
                            : 'bg-green-50 border-green-200 text-green-800'
                        }`}
                      >
                        {report.status === 'REJECTED' ? (
                          <XCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        )}
                        <div>
                          <span className="font-bold">
                            Admin Feedback ({report.reviewedBy?.name || 'Admin'}):{' '}
                          </span>
                          {report.adminFeedback}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <TaskReportModal
        key={selectedTaskForReport?._id || 'none'}
        task={selectedTaskForReport}
        isOpen={Boolean(selectedTaskForReport)}
        onClose={() => setSelectedTaskForReport(null)}
        onSubmitted={() => {
          queryClient.invalidateQueries(['myTasks']);
          queryClient.invalidateQueries(['myReports']);
          queryClient.invalidateQueries(['projects']);
        }}
      />
    </div>
  );
};

export default TaskReports;
