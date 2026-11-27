import React, { useEffect, useState, useCallback } from 'react';
import { AnimatePresence } from 'framer-motion';
import {
  X,
  Calendar,
  Activity,
  Zap,
  Trash2,
  Edit2,
  ShieldAlert,
  Paperclip,
  Plus,
  Loader2,
  File as FileIcon,
  CheckCircle2,
  Clock,
  Sliders,
  Award,
  ClipboardList,
  Upload,
} from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { toast } from 'sonner';
import TaskReportModal from './TaskReportModal';
import { formatActivityDescription } from '../utils/activityFormatter';

const TASK_STATUS_STYLE = {
  PENDING: 'bg-gray-100 text-gray-700',
  IN_PROGRESS: 'bg-blue-100 text-blue-700',
  UNDER_REVIEW: 'bg-amber-100 text-amber-800',
  COMPLETED: 'bg-green-100 text-green-700',
  REJECTED: 'bg-red-100 text-red-700',
};

const ProjectDrawer = ({ project, isOpen, onClose, onUpdate, onDelete }) => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ORG_ADMIN';
  const currentUserId = user?._id || user?.id;

  const [history, setHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [formData, setFormData] = useState({ title: '', description: '', status: '' });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Tasks & Progress state
  const [tasks, setTasks] = useState([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [teamMembers, setTeamMembers] = useState([]);
  const [showAddTask, setShowAddTask] = useState(false);
  const [taskForm, setTaskForm] = useState({
    title: '',
    description: '',
    assignedTo: '',
    priority: 'Medium',
    dueDate: '',
  });
  const [creatingTask, setCreatingTask] = useState(false);

  const [manualProgressValue, setManualProgressValue] = useState(0);
  const [updatingProgress, setUpdatingProgress] = useState(false);
  const [completionNotes, setCompletionNotes] = useState('');
  const [confirmingCompletion, setConfirmingCompletion] = useState(false);
  const [reportTask, setReportTask] = useState(null);

  const projectId = project?._id;
  const fetchDrawerData = useCallback(async () => {
    if (!projectId) return;
    setLoadingHistory(true);
    setLoadingTasks(true);
    try {
      const [histRes, tasksRes] = await Promise.all([
        api.get(`/projects/${projectId}/history`).catch(() => ({ data: { data: [] } })),
        api.get(`/tasks?projectId=${projectId}`).catch(() => ({ data: { data: [] } })),
      ]);
      setHistory(histRes.data.data || []);
      setTasks(tasksRes.data.data || []);
    } finally {
      setLoadingHistory(false);
      setLoadingTasks(false);
    }
  }, [projectId]);

  const handleStartEdit = () => {
    setFormData({
      title: project.title,
      description: project.description || '',
      status: project.status || 'TODO',
    });
    setEditMode(true);
  };

  useEffect(() => {
    if (!project?._id || !isOpen) return;
    let active = true;

    Promise.all([
      api.get(`/projects/${project._id}/history`).catch(() => ({ data: { data: [] } })),
      api.get(`/tasks?projectId=${project._id}`).catch(() => ({ data: { data: [] } })),
    ]).then(([histRes, tasksRes]) => {
      if (!active) return;
      setHistory(histRes.data.data || []);
      setTasks(tasksRes.data.data || []);
      setLoadingHistory(false);
      setLoadingTasks(false);
    });

    if (isAdmin) {
      api.get('/users')
        .then((res) => {
          if (!active) return;
          const members = res.data.data || [];
          setTeamMembers(members);
          if (members.length > 0) {
            const firstMember = members.find((m) => m.role === 'MEMBER') || members[0];
            setTaskForm((prev) => (prev.assignedTo ? prev : { ...prev, assignedTo: firstMember._id }));
          }
        })
        .catch(() => {});
    }

    return () => { active = false; };
  }, [project?._id, isOpen, isAdmin]);

  const handleSave = async () => {
    if (!isAdmin) return;
    setSaving(true);
    try {
      const res = await api.put(`/projects/${project._id}`, {
        title: formData.title,
        description: formData.description,
      });
      let updatedProject = res.data.data;
      if (formData.status !== project.status) {
        const statusRes = await api.patch(`/projects/${project._id}/status`, { status: formData.status });
        updatedProject = statusRes.data.data;
      }
      onUpdate(updatedProject);
      setEditMode(false);
      toast.success('Project updated');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to update project');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    if (!isAdmin) return;
    if (window.confirm('Are you sure you want to delete this project?')) {
      onDelete(project._id);
      onClose();
    }
  };

  const handleUploadAttachment = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setUploading(true);
    const formDataUpload = new FormData();
    formDataUpload.append('file', file);

    try {
      const uploadRes = await api.post('/upload', formDataUpload, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const uploadedFile = uploadRes.data.data;
      const updatedAttachments = [...(project.attachments || []), uploadedFile];
      const res = await api.put(`/projects/${project._id}`, { attachments: updatedAttachments });
      onUpdate(res.data.data);
      toast.success('File attached successfully');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteAttachment = async (attachmentIdOrIndex) => {
    if (!window.confirm('Remove this attachment?')) return;
    try {
      const updatedAttachments = (project.attachments || []).filter((att, index) =>
        att._id ? att._id !== attachmentIdOrIndex : index !== attachmentIdOrIndex
      );
      const res = await api.put(`/projects/${project._id}`, { attachments: updatedAttachments });
      onUpdate(res.data.data);
      toast.success('Attachment removed');
    } catch {
      toast.error('Failed to remove attachment');
    }
  };

  const handleCreateTask = async (e) => {
    e.preventDefault();
    if (!taskForm.title || !taskForm.assignedTo) {
      toast.error('Please enter a task title and select an assignee');
      return;
    }
    setCreatingTask(true);
    try {
      await api.post('/tasks', {
        projectId: project._id,
        ...taskForm,
      });
      toast.success('Task assigned successfully');
      setTaskForm((prev) => ({ ...prev, title: '', description: '', dueDate: '' }));
      setShowAddTask(false);
      await fetchDrawerData();
      onUpdate();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to assign task');
    } finally {
      setCreatingTask(false);
    }
  };

  const handleDeleteTask = async (taskId) => {
    if (!window.confirm('Delete this task?')) return;
    try {
      await api.delete(`/tasks/${taskId}`);
      toast.success('Task removed');
      await fetchDrawerData();
      onUpdate();
    } catch {
      toast.error('Failed to remove task');
    }
  };

  const handleModeSwitch = async (mode) => {
    if (!isAdmin || project.progressMode === mode) return;
    setUpdatingProgress(true);
    try {
      const { data } = await api.patch(`/projects/${project._id}/progress-mode`, { progressMode: mode });
      toast.success(`Switched to ${mode === 'AUTOMATIC' ? 'Automatic' : 'Manual'} progress mode`);
      onUpdate(data.data);
      fetchDrawerData();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to switch progress mode');
    } finally {
      setUpdatingProgress(false);
    }
  };

  const handleSaveManualProgress = async () => {
    setUpdatingProgress(true);
    try {
      const { data } = await api.patch(`/projects/${project._id}/progress`, {
        progress: Number(manualProgressValue),
      });
      toast.success(`Manual progress updated to ${data.data.progress}%`);
      onUpdate(data.data);
      fetchDrawerData();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to update manual progress');
    } finally {
      setUpdatingProgress(false);
    }
  };

  const handleConfirmFinalCompletion = async () => {
    setConfirmingCompletion(true);
    try {
      const { data } = await api.post(`/projects/${project._id}/complete`, { completionNotes });
      toast.success('Project confirmed as Completed!');
      setCompletionNotes('');
      onUpdate(data.data);
      fetchDrawerData();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to confirm project completion');
    } finally {
      setConfirmingCompletion(false);
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'IN_PROGRESS':
        return 'bg-blue-100 text-blue-700';
      case 'DONE':
        return 'bg-green-100 text-green-700';
      default:
        return 'bg-gray-100 text-gray-700';
    }
  };

  const stats = project?.taskStats || {
    totalTasks: tasks.length,
    completedTasks: tasks.filter((t) => t.status === 'COMPLETED').length,
    underReviewTasks: tasks.filter((t) => t.status === 'UNDER_REVIEW').length,
    pendingTasks: tasks.filter((t) => ['PENDING', 'IN_PROGRESS'].includes(t.status)).length,
    rejectedTasks: tasks.filter((t) => t.status === 'REJECTED').length,
    remainingTasks: tasks.filter((t) => t.status !== 'COMPLETED').length,
  };

  const displayProgress = typeof project?.progress === 'number' ? project.progress : 0;
  const canConfirmCompletion =
    isAdmin &&
    project?.completionStatus !== 'COMPLETED' &&
    (stats.totalTasks === 0 || stats.completedTasks === stats.totalTasks);

  return (
    <AnimatePresence>
      {isOpen && project && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-gray-900/40 backdrop-blur-sm z-[200]"
          />
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            className="fixed top-0 right-0 h-full w-full max-w-xl bg-white shadow-2xl z-[201] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/70">
              <div>
                <h2 className="text-lg font-bold text-gray-900 truncate pr-4">Project Workspace</h2>
                <p className="text-xs text-gray-500">Tasks, progress mode, evidence & activity</p>
              </div>
              <button onClick={onClose} className="p-2 text-gray-400 hover:bg-gray-200 rounded-full transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto">
              <div className="p-6 space-y-7">
                {/* Overview */}
                <section>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider">Overview</h3>
                    {isAdmin && !editMode && (
                      <button
                        onClick={handleStartEdit}
                        className="text-indigo-600 text-xs font-semibold hover:text-indigo-700 flex items-center"
                      >
                        <Edit2 className="w-3.5 h-3.5 mr-1" /> Edit
                      </button>
                    )}
                  </div>

                  {editMode ? (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-medium text-gray-500 mb-1">Title</label>
                        <input
                          value={formData.title}
                          onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                          className="w-full px-3 py-2 border rounded-xl focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-500 mb-1">Description</label>
                        <textarea
                          value={formData.description}
                          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                          className="w-full px-3 py-2 border rounded-xl focus:ring-2 focus:ring-indigo-500"
                          rows="3"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-500 mb-1">Status</label>
                        <select
                          value={formData.status}
                          onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                          className="w-full px-3 py-2 border rounded-xl focus:ring-2 focus:ring-indigo-500"
                        >
                          <option value="TODO">To Do</option>
                          <option value="IN_PROGRESS">In Progress</option>
                          <option value="DONE">Done</option>
                        </select>
                      </div>
                      <div className="flex gap-2 pt-2">
                        <button
                          onClick={handleSave}
                          disabled={saving}
                          className="px-4 py-2 bg-indigo-600 text-white rounded-xl font-medium text-sm hover:bg-indigo-700"
                        >
                          {saving ? 'Saving...' : 'Save Changes'}
                        </button>
                        <button
                          onClick={() => setEditMode(false)}
                          className="px-4 py-2 bg-gray-100 text-gray-700 rounded-xl font-medium text-sm hover:bg-gray-200"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className="flex items-start justify-between mb-2 gap-3">
                        <h1 className="text-xl font-bold text-gray-900">{project.title}</h1>
                        <span className={`px-2.5 py-1 text-xs font-bold rounded-full flex-shrink-0 ${getStatusColor(project.status || 'TODO')}`}>
                          {(project.status || 'TODO').replace('_', ' ')}
                        </span>
                      </div>
                      <p className="text-gray-600 text-sm whitespace-pre-wrap">
                        {project.description || 'No description provided.'}
                      </p>

                      <div className="mt-3 flex flex-wrap items-center text-xs text-gray-500 gap-4">
                        <span className="flex items-center">
                          <Calendar className="w-3.5 h-3.5 mr-1" /> {new Date(project.createdAt).toLocaleDateString()}
                        </span>
                        <span className="flex items-center">
                          <Activity className="w-3.5 h-3.5 mr-1" /> Health: {project.activityScore || 100}%
                        </span>
                        {project.completionStatus === 'COMPLETED' && (
                          <span className="px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-semibold flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Verified Completed
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </section>

                <hr className="border-gray-100" />

                {/* Progress & Tracking Mode Section */}
                <section className="bg-gray-50 rounded-2xl p-4 border border-gray-100 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sliders className="w-4 h-4 text-indigo-600" />
                      <h3 className="text-sm font-bold text-gray-900">Project Progress</h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 text-[11px] font-bold rounded-full ${
                          project.progressMode === 'MANUAL'
                            ? 'bg-purple-100 text-purple-700'
                            : 'bg-indigo-100 text-indigo-700'
                        }`}
                      >
                        {project.progressMode === 'MANUAL' ? 'Manual Mode' : 'Automatic Mode'}
                      </span>
                      <span className="text-sm font-extrabold text-indigo-600">{displayProgress}%</span>
                    </div>
                  </div>

                  <div className="w-full bg-gray-200 rounded-full h-2.5 overflow-hidden">
                    <div
                      className={`h-2.5 rounded-full transition-all duration-300 ${
                        displayProgress === 100 ? 'bg-green-500' : 'bg-indigo-600'
                      }`}
                      style={{ width: `${displayProgress}%` }}
                    />
                  </div>

                  {/* Task breakdown metrics */}
                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div className="bg-white p-2 rounded-xl border border-gray-100">
                      <p className="text-[11px] text-gray-500">Approved</p>
                      <p className="text-sm font-bold text-green-600">{stats.completedTasks}</p>
                    </div>
                    <div className="bg-white p-2 rounded-xl border border-gray-100">
                      <p className="text-[11px] text-gray-500">Under Review</p>
                      <p className="text-sm font-bold text-amber-600">{stats.underReviewTasks}</p>
                    </div>
                    <div className="bg-white p-2 rounded-xl border border-gray-100">
                      <p className="text-[11px] text-gray-500">Pending</p>
                      <p className="text-sm font-bold text-blue-600">{stats.pendingTasks + (stats.rejectedTasks || 0)}</p>
                    </div>
                    <div className="bg-white p-2 rounded-xl border border-gray-100">
                      <p className="text-[11px] text-gray-500">Remaining</p>
                      <p className="text-sm font-bold text-gray-800">{stats.remainingTasks}</p>
                    </div>
                  </div>

                  {isAdmin && (
                    <div className="pt-2 border-t border-gray-200/70 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-gray-600">Progress Tracking Mode</span>
                        <div className="flex bg-white border border-gray-200 rounded-lg p-0.5">
                          <button
                            type="button"
                            disabled={updatingProgress}
                            onClick={() => handleModeSwitch('AUTOMATIC')}
                            className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                              project.progressMode !== 'MANUAL'
                                ? 'bg-indigo-600 text-white'
                                : 'text-gray-600 hover:bg-gray-50'
                            }`}
                          >
                            Automatic
                          </button>
                          <button
                            type="button"
                            disabled={updatingProgress}
                            onClick={() => handleModeSwitch('MANUAL')}
                            className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                              project.progressMode === 'MANUAL'
                                ? 'bg-purple-600 text-white'
                                : 'text-gray-600 hover:bg-gray-50'
                            }`}
                          >
                            Manual
                          </button>
                        </div>
                      </div>

                      {project.progressMode === 'MANUAL' ? (
                        <div className="flex items-center gap-3">
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={manualProgressValue}
                            onChange={(e) => setManualProgressValue(Number(e.target.value))}
                            className="flex-1 accent-purple-600"
                          />
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={manualProgressValue}
                            onChange={(e) => setManualProgressValue(Math.min(100, Math.max(0, Number(e.target.value))))}
                            className="w-16 px-2 py-1 text-xs border border-gray-300 rounded-lg text-center"
                          />
                          <button
                            type="button"
                            onClick={handleSaveManualProgress}
                            disabled={updatingProgress}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-purple-600 hover:bg-purple-700 rounded-lg"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <p className="text-[11px] text-gray-500">
                          Calculated automatically from Admin-approved tasks ({stats.completedTasks}/{stats.totalTasks} approved).
                        </p>
                      )}
                    </div>
                  )}

                  {/* Admin Final Project Completion Approval */}
                  {project.completionStatus === 'READY_FOR_REVIEW' && (
                    <div className="p-3.5 bg-purple-50 border border-purple-200 rounded-xl space-y-2.5">
                      <div className="flex items-center gap-2 text-purple-900 font-bold text-xs">
                        <Award className="w-4 h-4 text-purple-600" />
                        All tasks approved — Ready for Admin Final Completion Review
                      </div>
                      {isAdmin && (
                        <>
                          <input
                            type="text"
                            placeholder="Optional completion notes..."
                            value={completionNotes}
                            onChange={(e) => setCompletionNotes(e.target.value)}
                            className="w-full px-3 py-1.5 text-xs border border-purple-200 rounded-lg bg-white"
                          />
                          <button
                            type="button"
                            onClick={handleConfirmFinalCompletion}
                            disabled={confirmingCompletion}
                            className="w-full py-2 text-xs font-bold text-white bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 rounded-xl flex items-center justify-center gap-1.5"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            {confirmingCompletion ? 'Confirming...' : 'Confirm Final Project Completion'}
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {canConfirmCompletion && project.completionStatus !== 'READY_FOR_REVIEW' && (
                    <button
                      type="button"
                      onClick={handleConfirmFinalCompletion}
                      disabled={confirmingCompletion}
                      className="w-full py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 rounded-xl flex items-center justify-center gap-1.5"
                    >
                      <Award className="w-4 h-4" /> Confirm Project Completion
                    </button>
                  )}
                </section>

                <hr className="border-gray-100" />

                {/* Assigned Tasks Section */}
                <section>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider flex items-center gap-1.5">
                      <ClipboardList className="w-4 h-4 text-indigo-500" /> Project Tasks ({tasks.length})
                    </h3>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setShowAddTask(!showAddTask)}
                        className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" /> Assign Task
                      </button>
                    )}
                  </div>

                  {isAdmin && showAddTask && (
                    <form
                      onSubmit={handleCreateTask}
                      className="mb-4 p-4 bg-indigo-50/50 border border-indigo-100 rounded-xl space-y-3"
                    >
                      <input
                        type="text"
                        required
                        placeholder="Task title *"
                        value={taskForm.title}
                        onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                        className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg bg-white"
                      />
                      <textarea
                        rows={2}
                        placeholder="Task instructions..."
                        value={taskForm.description}
                        onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
                        className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg bg-white"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          required
                          value={taskForm.assignedTo}
                          onChange={(e) => setTaskForm({ ...taskForm, assignedTo: e.target.value })}
                          className="px-2.5 py-2 text-xs border border-gray-300 rounded-lg bg-white"
                        >
                          <option value="">Select Assignee *</option>
                          {teamMembers.map((m) => (
                            <option key={m._id} value={m._id}>
                              {m.name} ({m.role === 'ORG_ADMIN' ? 'Admin' : 'Member'})
                            </option>
                          ))}
                        </select>
                        <select
                          value={taskForm.priority}
                          onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}
                          className="px-2.5 py-2 text-xs border border-gray-300 rounded-lg bg-white"
                        >
                          <option value="Low">Low Priority</option>
                          <option value="Medium">Medium Priority</option>
                          <option value="High">High Priority</option>
                          <option value="Critical">Critical Priority</option>
                        </select>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="date"
                          value={taskForm.dueDate}
                          onChange={(e) => setTaskForm({ ...taskForm, dueDate: e.target.value })}
                          className="px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg bg-white"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setShowAddTask(false)}
                            className="px-3 py-1.5 text-xs text-gray-600 bg-white border border-gray-200 rounded-lg"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={creatingTask}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
                          >
                            {creatingTask ? 'Assigning...' : 'Create & Assign'}
                          </button>
                        </div>
                      </div>
                    </form>
                  )}

                  {loadingTasks ? (
                    <div className="h-16 bg-gray-50 rounded-xl animate-pulse" />
                  ) : tasks.length === 0 ? (
                    <p className="text-xs text-gray-500 bg-gray-50 p-4 rounded-xl border border-dashed border-gray-200 text-center">
                      No tasks assigned to this project yet.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {tasks.map((t) => {
                        const isMine = (t.assignedTo?._id || t.assignedTo)?.toString() === currentUserId?.toString();
                        const canSubmitReport = isMine && ['PENDING', 'IN_PROGRESS', 'REJECTED'].includes(t.status);

                        return (
                          <div
                            key={t._id}
                            className="p-3 bg-gray-50 border border-gray-100 rounded-xl flex items-start justify-between gap-3"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="text-xs font-bold text-gray-900">{t.title}</p>
                                <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${TASK_STATUS_STYLE[t.status] || TASK_STATUS_STYLE.PENDING}`}>
                                  {t.status.replace('_', ' ')}
                                </span>
                              </div>
                              <p className="text-[11px] text-gray-500 mt-0.5">
                                Assigned to <span className="font-semibold text-gray-700">{t.assignedTo?.name || 'Member'}</span>
                                {' • '}{t.priority}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 flex-shrink-0">
                              {canSubmitReport && (
                                <button
                                  type="button"
                                  onClick={() => setReportTask({ ...t, projectId: project })}
                                  className="px-2.5 py-1 text-[11px] font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg flex items-center gap-1"
                                >
                                  <Upload className="w-3 h-3" />
                                  {t.status === 'REJECTED' ? 'Resubmit' : 'Report'}
                                </button>
                              )}
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTask(t._id)}
                                  className="p-1 text-gray-400 hover:text-red-600 rounded-lg"
                                  title="Delete Task"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                <hr className="border-gray-100" />

                {/* AI Insights Section */}
                <section>
                  <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3 flex items-center">
                    <Zap className="w-4 h-4 mr-1.5 text-yellow-500" /> AI Insights
                  </h3>
                  <div className="bg-indigo-50/50 border border-indigo-100 rounded-xl p-4">
                    {project.riskScore > 50 ? (
                      <p className="text-sm text-red-700 flex items-start">
                        <ShieldAlert className="w-4 h-4 mr-2 flex-shrink-0 mt-0.5" />
                        This project is showing high risk. It hasn't been updated in a while. Consider reviewing pending tasks.
                      </p>
                    ) : (
                      <p className="text-sm text-indigo-700 flex items-start">
                        <Zap className="w-4 h-4 mr-2 flex-shrink-0 mt-0.5 text-indigo-500" />
                        This project is active and healthy. Keep up the good work!
                      </p>
                    )}
                  </div>
                </section>

                <hr className="border-gray-100" />

                {/* Attachments Section */}
                <section>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider flex items-center">
                      <Paperclip className="w-4 h-4 mr-1.5 text-indigo-500" /> Attachments
                    </h3>
                    {isAdmin && (
                      <label className="text-indigo-600 text-xs font-semibold hover:text-indigo-700 cursor-pointer flex items-center">
                        <Plus className="w-3.5 h-3.5 mr-1" /> Add File
                        <input type="file" onChange={handleUploadAttachment} className="hidden" />
                      </label>
                    )}
                  </div>

                  {uploading && (
                    <div className="flex items-center space-x-2 text-xs text-gray-500 mb-3 animate-pulse">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500" />
                      <span>Uploading attachment...</span>
                    </div>
                  )}

                  {!project.attachments || project.attachments.length === 0 ? (
                    <p className="text-xs text-gray-500 bg-gray-50 p-3 rounded-xl border border-dashed border-gray-200 text-center">
                      No files attached to this project.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {project.attachments.map((file, i) => (
                        <div
                          key={i}
                          className="flex items-center justify-between p-3 bg-gray-50 hover:bg-indigo-50/30 border border-gray-100 rounded-xl transition-all"
                        >
                          <a
                            href={file.url.startsWith('/') ? `${api.defaults.baseURL.replace('/api', '')}${file.url}` : file.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center space-x-2 truncate hover:underline text-sm font-medium text-gray-700"
                          >
                            <FileIcon className="w-4 h-4 text-indigo-500 flex-shrink-0" />
                            <span className="truncate max-w-[220px]">{file.name}</span>
                          </a>
                          {isAdmin && (
                            <button
                              onClick={() => handleDeleteAttachment(file._id || i)}
                              className="p-1 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all"
                              title="Delete Attachment"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <hr className="border-gray-100" />

                {/* Activity History Section */}
                <section>
                  <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Activity History</h3>
                  {loadingHistory ? (
                    <div className="animate-pulse space-y-3">
                      <div className="h-12 bg-gray-100 rounded-xl"></div>
                      <div className="h-12 bg-gray-100 rounded-xl"></div>
                    </div>
                  ) : history.length === 0 ? (
                    <p className="text-sm text-gray-500">No recent activity.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {history.map((log) => (
                        <div key={log._id} className="flex items-start space-x-3 p-3 bg-gray-50 rounded-xl border border-gray-100">
                          <div className="w-2 h-2 mt-1.5 rounded-full bg-indigo-500 flex-shrink-0"></div>
                          <div>
                            <div className="text-xs font-semibold text-gray-900">
                              {formatActivityDescription(log)}
                            </div>
                            <div className="text-[11px] text-gray-500 flex items-center mt-0.5">
                              <span>{new Date(log.createdAt).toLocaleString()}</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>

            {/* Footer Actions */}
            {isAdmin && (
              <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex justify-end">
                <button
                  onClick={handleDelete}
                  className="px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 rounded-xl transition-colors flex items-center"
                >
                  <Trash2 className="w-4 h-4 mr-2" /> Delete Project
                </button>
              </div>
            )}
          </motion.div>

          <TaskReportModal
            key={reportTask?._id || 'none'}
            task={reportTask}
            isOpen={Boolean(reportTask)}
            onClose={() => setReportTask(null)}
            onSubmitted={() => {
              fetchDrawerData();
              onUpdate();
            }}
          />
        </>
      )}
    </AnimatePresence>
  );
};

export default ProjectDrawer;
