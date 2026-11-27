import React, { useState } from 'react';
import { X, Upload, FileText, Image as ImageIcon, Trash2, AlertTriangle, Loader2, Send } from 'lucide-react';
import api from '../services/api';
import { toast } from 'sonner';

const ALLOWED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf', '.txt', '.csv', '.md', '.doc', '.docx'];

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

const TaskReportModal = ({ task, isOpen, onClose, onSubmitted }) => {
  const isResubmit = task?.status === 'REJECTED';
  const previousFeedback = task?.latestReportId?.adminFeedback || '';
  const [workDescription, setWorkDescription] = useState(
    isResubmit && task?.latestReportId?.workDescription ? task.latestReportId.workDescription : ''
  );
  const [evidence, setEvidence] = useState(
    isResubmit && Array.isArray(task?.latestReportId?.evidence) ? task.latestReportId.evidence : []
  );
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen || !task) return null;

  const handleFileUpload = async (e) => {
    const selectedFiles = Array.from(e.target.files || []);
    if (selectedFiles.length === 0) return;

    for (const file of selectedFiles) {
      const ext = '.' + file.name.split('.').pop().toLowerCase();
      if (!ALLOWED_EXTENSIONS.includes(ext)) {
        toast.error(`File "${file.name}" is not allowed. Allowed: PNG, JPG, WEBP, GIF, PDF, TXT, CSV, MD, DOC, DOCX.`);
        e.target.value = '';
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        toast.error(`File "${file.name}" exceeds the 10MB limit.`);
        e.target.value = '';
        return;
      }
    }

    setUploading(true);
    try {
      const formData = new FormData();
      selectedFiles.forEach((f) => formData.append('files', f));

      const { data } = await api.post('/upload/evidence', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setEvidence((prev) => [...prev, ...(data.data || [])]);
      toast.success(`${data.data.length} evidence file(s) uploaded`);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to upload evidence');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleRemoveEvidence = (index) => {
    setEvidence((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!workDescription || workDescription.trim().length < 5) {
      toast.error('Please enter at least 5 characters describing the completed work.');
      return;
    }

    setSubmitting(true);
    try {
      const reportId = task?.latestReportId?._id || task?.latestReportId;
      if (isResubmit && reportId) {
        await api.post(`/reports/${reportId}/resubmit`, {
          workDescription: workDescription.trim(),
          evidence,
        });
      } else {
        await api.post('/reports', {
          taskId: task._id,
          workDescription: workDescription.trim(),
          evidence,
        });
      }

      toast.success(
        isResubmit
          ? 'Task report resubmitted for Admin verification!'
          : 'Task completion report submitted for Admin verification!'
      );
      onSubmitted?.();
      onClose();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to submit report');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[250] flex items-center justify-center p-4 bg-gray-900/50 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/70">
          <div>
            <h3 className="text-lg font-bold text-gray-900">
              {isResubmit ? 'Resubmit Task Completion Report' : 'Submit Task Completion Report'}
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Task: <span className="font-semibold text-gray-700">{task.title}</span>
              {task.projectId?.title ? ` • ${task.projectId.title}` : ''}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-200/70 rounded-full transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto">
          {isResubmit && previousFeedback && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-red-800 uppercase tracking-wider">Previous Admin Rejection Feedback</p>
                <p className="text-sm text-red-700 mt-1">{previousFeedback}</p>
              </div>
            </div>
          )}

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1.5">
              Completed Work Description <span className="text-red-500">*</span>
            </label>
            <textarea
              rows={4}
              required
              value={workDescription}
              onChange={(e) => setWorkDescription(e.target.value)}
              placeholder="Describe what you implemented, verified, or resolved, along with test notes..."
              className="w-full px-3.5 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm"
            />
            <p className="text-xs text-gray-400 mt-1">
              An Admin will review this description and supporting evidence before marking the task complete.
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-sm font-semibold text-gray-700">
                Screenshots & Supporting Evidence
              </label>
              <span className="text-xs text-gray-400">PNG, JPG, WEBP, GIF, PDF, DOC, TXT (max 10MB)</span>
            </div>

            <label className="flex flex-col items-center justify-center w-full py-5 px-4 border-2 border-dashed border-gray-300 rounded-xl cursor-pointer hover:border-indigo-400 hover:bg-indigo-50/30 transition-colors">
              {uploading ? (
                <div className="flex items-center gap-2 text-indigo-600 text-sm font-medium">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Uploading evidence...
                </div>
              ) : (
                <>
                  <Upload className="w-6 h-6 text-indigo-500 mb-1.5" />
                  <span className="text-sm font-medium text-gray-700">Click to upload screenshots or documents</span>
                  <span className="text-xs text-gray-400 mt-0.5">Up to 5 files per batch</span>
                </>
              )}
              <input
                type="file"
                multiple
                accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.txt,.csv,.md,.doc,.docx"
                onChange={handleFileUpload}
                disabled={uploading}
                className="hidden"
              />
            </label>

            {evidence.length > 0 && (
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {evidence.map((item, idx) => (
                  <div
                    key={`${item.url}-${idx}`}
                    className="flex items-center justify-between p-2.5 bg-gray-50 border border-gray-200 rounded-xl"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {isImageFile(item) ? (
                        <img
                          src={resolveAssetUrl(item.url)}
                          alt={item.name}
                          className="w-10 h-10 rounded-lg object-cover border border-gray-200 flex-shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-indigo-50 flex items-center justify-center flex-shrink-0">
                          <FileText className="w-5 h-5 text-indigo-600" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <a
                          href={resolveAssetUrl(item.url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-semibold text-gray-800 hover:text-indigo-600 truncate block"
                        >
                          {item.name}
                        </a>
                        <span className="text-[11px] text-gray-400 flex items-center gap-1">
                          {isImageFile(item) ? <ImageIcon className="w-3 h-3" /> : <FileText className="w-3 h-3" />}
                          Attached
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveEvidence(idx)}
                      className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      title="Remove"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-xl hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || uploading}
              className="px-5 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 shadow-sm disabled:opacity-50 flex items-center gap-2"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {submitting ? 'Submitting...' : isResubmit ? 'Resubmit Report' : 'Submit for Review'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default TaskReportModal;
