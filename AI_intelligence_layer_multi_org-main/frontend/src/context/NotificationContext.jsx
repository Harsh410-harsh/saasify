import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useSocket } from './SocketContext';
import { useAuth } from './AuthContext';
import api from '../services/api';
import { toast } from 'sonner';

const NotificationContext = createContext();

export const useNotifications = () => useContext(NotificationContext);

export const NotificationProvider = ({ children }) => {
  const socket = useSocket();
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const { data } = await api.get('/notifications');
      setNotifications(data.data || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // Ignore silent failure on initial load
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    api.get('/notifications')
      .then(({ data }) => {
        if (active) {
          setNotifications(data.data || []);
          setUnreadCount(data.unreadCount || 0);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    if (!socket || !user) return;

    const handleNotificationCreated = (notif) => {
      setNotifications((prev) => {
        if (prev.some((n) => n._id === notif._id || n.id === notif._id)) return prev;
        return [notif, ...prev];
      });
      setUnreadCount((prev) => prev + 1);

      if (notif.type === 'REPORT_REJECTED' || notif.type === 'ADMIN_FEEDBACK_RECEIVED') {
        toast.warning(notif.message);
      } else if (notif.type === 'REPORT_APPROVED' || notif.type === 'PROJECT_COMPLETED') {
        toast.success(notif.message);
      } else if (
        notif.type === 'REPORT_SUBMITTED' ||
        notif.type === 'REPORT_RESUBMITTED' ||
        notif.type === 'PROJECT_READY_FOR_COMPLETION' ||
        notif.type === 'TASK_ASSIGNED'
      ) {
        toast.info(notif.message);
      }
    };

    socket.on('NOTIFICATION_CREATED', handleNotificationCreated);

    return () => {
      socket.off('NOTIFICATION_CREATED', handleNotificationCreated);
    };
  }, [socket, user]);

  const markAsRead = async (id) => {
    const target = notifications.find((n) => (n._id || n.id) === id);
    if (!target || target.read) return;

    setNotifications((prev) =>
      prev.map((n) => ((n._id || n.id) === id ? { ...n, read: true } : n))
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));

    try {
      await api.patch(`/notifications/${id}/read`);
    } catch {
      fetchNotifications();
    }
  };

  const markAllAsRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
    try {
      await api.patch('/notifications/read-all');
    } catch {
      fetchNotifications();
    }
  };

  const clearAll = async () => {
    setNotifications([]);
    setUnreadCount(0);
    try {
      await api.delete('/notifications');
    } catch {
      fetchNotifications();
    }
  };

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        loading,
        fetchNotifications,
        markAsRead,
        markAllAsRead,
        clearAll,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};
