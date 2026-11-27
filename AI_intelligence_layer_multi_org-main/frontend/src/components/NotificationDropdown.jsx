import React, { useState, useRef, useEffect } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  XCircle,
  FileText,
  Upload,
  Award,
  ClipboardList,
  MessageSquare,
  Zap,
  UserPlus,
  Folder,
  Trash2,
} from 'lucide-react';
import { useNotifications } from '../context/NotificationContext';
import { AnimatePresence } from 'framer-motion';

const NotificationDropdown = () => {
  const [isOpen, setIsOpen] = useState(false);
  const { notifications, unreadCount, markAsRead, markAllAsRead, clearAll } = useNotifications();
  const dropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const getIcon = (type) => {
    switch (type) {
      case 'TASK_ASSIGNED':
        return <ClipboardList className="w-4 h-4 text-indigo-500" />;
      case 'REPORT_SUBMITTED':
      case 'REPORT_SUBMITTED_CONFIRMATION':
      case 'REPORT_RESUBMITTED':
        return <FileText className="w-4 h-4 text-blue-500" />;
      case 'EVIDENCE_UPLOADED':
        return <Upload className="w-4 h-4 text-cyan-500" />;
      case 'REPORT_APPROVED':
        return <CheckCircle2 className="w-4 h-4 text-green-600" />;
      case 'REPORT_REJECTED':
        return <XCircle className="w-4 h-4 text-red-500" />;
      case 'ADMIN_FEEDBACK_RECEIVED':
        return <MessageSquare className="w-4 h-4 text-amber-500" />;
      case 'PROJECT_READY_FOR_COMPLETION':
      case 'PROJECT_COMPLETED':
        return <Award className="w-4 h-4 text-purple-600" />;
      case 'PROJECT_CREATED':
      case 'PROJECT_UPDATED':
        return <Folder className="w-4 h-4 text-blue-500" />;
      case 'PROJECT_DELETED':
        return <Trash2 className="w-4 h-4 text-red-500" />;
      case 'USER_INVITED':
        return <UserPlus className="w-4 h-4 text-green-500" />;
      default:
        return <Zap className="w-4 h-4 text-yellow-500" />;
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="relative p-2 text-gray-400 hover:text-gray-600 focus:outline-none transition-colors rounded-full hover:bg-gray-100"
        aria-label="Notifications"
      >
        <Bell className="w-6 h-6" />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold text-white bg-red-500 rounded-full ring-2 ring-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            transition={{ duration: 0.15 }}
            className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-xl border border-gray-100 z-50 overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-gray-50/70">
              <div className="flex items-center space-x-2">
                <h3 className="text-sm font-semibold text-gray-900">Notifications</h3>
                {unreadCount > 0 && (
                  <span className="px-2 py-0.5 text-[10px] font-bold bg-indigo-100 text-indigo-700 rounded-full">
                    {unreadCount} new
                  </span>
                )}
              </div>
              <div className="flex gap-3">
                {unreadCount > 0 && (
                  <button
                    onClick={markAllAsRead}
                    className="text-xs text-indigo-600 hover:text-indigo-700 font-medium flex items-center"
                  >
                    <Check className="w-3 h-3 mr-1" /> Mark all read
                  </button>
                )}
                {notifications.length > 0 && (
                  <button onClick={clearAll} className="text-xs text-red-600 hover:text-red-700 font-medium">
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="max-h-96 overflow-y-auto">
              {notifications.length === 0 ? (
                <div className="p-8 text-center text-gray-500 text-sm">
                  <Bell className="w-8 h-8 mx-auto text-gray-300 mb-2" />
                  No notifications yet
                </div>
              ) : (
                <div className="divide-y divide-gray-50">
                  {notifications.map((notif) => {
                    const id = notif._id || notif.id;
                    return (
                      <div
                        key={id}
                        onClick={() => markAsRead(id)}
                        className={`p-4 hover:bg-gray-50 cursor-pointer transition-colors flex gap-3 ${
                          !notif.read ? 'bg-indigo-50/40' : ''
                        }`}
                      >
                        <div className="mt-1 flex-shrink-0">{getIcon(notif.type)}</div>
                        <div className="flex-1 min-w-0">
                          {notif.title && (
                            <p className="text-xs font-bold text-gray-900 mb-0.5">{notif.title}</p>
                          )}
                          <p className={`text-sm leading-snug ${!notif.read ? 'font-medium text-gray-900' : 'text-gray-600'}`}>
                            {notif.message}
                          </p>
                          <p className="text-xs text-gray-400 mt-1">
                            {new Date(notif.createdAt).toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </p>
                        </div>
                        {!notif.read && (
                          <div className="flex-shrink-0 flex items-center">
                            <span className="w-2 h-2 bg-indigo-600 rounded-full"></span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default NotificationDropdown;
