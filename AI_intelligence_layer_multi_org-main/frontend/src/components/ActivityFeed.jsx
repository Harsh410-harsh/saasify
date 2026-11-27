import React, { useEffect, useState } from 'react';
import { useSocket } from '../context/SocketContext';
import api from '../services/api';
import {
  Folder,
  Zap,
  UserPlus,
  Trash2,
  Activity,
  CheckCircle2,
  XCircle,
  FileText,
  ClipboardList,
  Sliders,
  Award,
  Upload,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { formatActivityDescription } from '../utils/activityFormatter';

const MotionDiv = motion.div;

const getIcon = (action) => {
  switch (action) {
    case 'CREATE_PROJECT':
      return <Folder className="w-4 h-4 text-blue-500" />;
    case 'UPDATE_PROJECT':
    case 'UPDATE_PROJECT_STATUS':
      return <Zap className="w-4 h-4 text-amber-500" />;
    case 'DELETE_PROJECT':
    case 'TASK_DELETED':
      return <Trash2 className="w-4 h-4 text-red-500" />;
    case 'USER_INVITED':
      return <UserPlus className="w-4 h-4 text-green-500" />;
    case 'TASK_ASSIGNED':
      return <ClipboardList className="w-4 h-4 text-indigo-500" />;
    case 'TASK_REPORT_SUBMITTED':
    case 'TASK_REPORT_RESUBMITTED':
      return <FileText className="w-4 h-4 text-blue-600" />;
    case 'EVIDENCE_UPLOADED':
      return <Upload className="w-4 h-4 text-cyan-600" />;
    case 'TASK_REPORT_APPROVED':
      return <CheckCircle2 className="w-4 h-4 text-green-600" />;
    case 'TASK_REPORT_REJECTED':
      return <XCircle className="w-4 h-4 text-red-600" />;
    case 'PROJECT_PROGRESS_MODE_CHANGED':
    case 'PROJECT_PROGRESS_UPDATED':
      return <Sliders className="w-4 h-4 text-indigo-600" />;
    case 'PROJECT_READY_FOR_COMPLETION':
    case 'PROJECT_COMPLETION_APPROVED':
      return <Award className="w-4 h-4 text-purple-600" />;
    default:
      return <Activity className="w-4 h-4 text-gray-500" />;
  }
};

const ActivityFeed = () => {
  const socket = useSocket();
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api.get('/audit/activity?limit=25')
      .then(({ data }) => {
        if (active) setActivities(data.data || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!socket) return;

    const handleActivity = (entry) => {
      if (!entry) return;
      setActivities((prev) => {
        if (prev.some((a) => a._id === entry._id)) return prev;
        return [entry, ...prev].slice(0, 30);
      });
    };

    socket.on('ACTIVITY_CREATED', handleActivity);
    return () => {
      socket.off('ACTIVITY_CREATED', handleActivity);
    };
  }, [socket]);

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 flex flex-col h-full">
      <div className="flex items-center space-x-2 mb-5">
        <Activity className="w-5 h-5 text-indigo-500" />
        <h3 className="text-lg font-semibold text-gray-900">Activity History</h3>
        <span className="relative flex h-2 w-2 ml-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
          <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-500"></span>
        </span>
      </div>

      <div className="flex-1 overflow-y-auto pr-1 max-h-[420px]">
        {loading ? (
          <div className="space-y-3 animate-pulse">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-14 bg-gray-50 rounded-xl" />
            ))}
          </div>
        ) : activities.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-40 text-gray-400">
            <Activity className="w-8 h-8 mb-2 opacity-20" />
            <p className="text-sm">No activity recorded yet.</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            <AnimatePresence>
              {activities.map((entry) => (
                <MotionDiv
                  key={entry._id}
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className="flex items-start space-x-3 p-3 rounded-xl hover:bg-gray-50 transition-colors border border-gray-50"
                >
                  <div className="flex-shrink-0 mt-0.5 p-2 bg-white rounded-full shadow-sm border border-gray-100">
                    {getIcon(entry.action)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-gray-800 font-medium leading-snug">
                      {formatActivityDescription(entry)}
                    </p>
                    <p className="text-xs text-gray-400 mt-1">
                      {new Date(entry.createdAt).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                </MotionDiv>
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  );
};

export default ActivityFeed;
