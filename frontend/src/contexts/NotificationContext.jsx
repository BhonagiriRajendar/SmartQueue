import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { useSocket } from './SocketContext';

const NotificationContext = createContext(null);

const MAX_NOTIFICATIONS = 50;
const STORAGE_KEY = 'sq_in_app_notifications';

export function NotificationProvider({ children }) {
  const { socket, isConnected } = useSocket();
  const [notifications, setNotifications] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Sync notifications to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(notifications));
    } catch (e) {
      console.warn('Could not persist notifications to localStorage', e);
    }
  }, [notifications]);

  const addNotification = useCallback((payload) => {
    if (!payload) return;
    const newNotification = {
      id: payload.id || `notif_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      title: payload.title || 'Notification',
      message: payload.message || '',
      type: payload.type || 'info', // 'info' | 'success' | 'warning' | 'urgent'
      createdAt: payload.createdAt || payload.timestamp || new Date().toISOString(),
      read: false,
      data: payload.data || null,
    };

    setNotifications((prev) => [newNotification, ...prev].slice(0, MAX_NOTIFICATIONS));
  }, []);

  // Listen for socket 'notification:new'
  useEffect(() => {
    if (!socket) return;

    const handleNewNotification = (data) => {
      addNotification(data);
    };

    socket.on('notification:new', handleNewNotification);

    return () => {
      socket.off('notification:new', handleNewNotification);
    };
  }, [socket, isConnected, addNotification]);

  const markRead = useCallback((id) => {
    setNotifications((prev) =>
      prev.map((item) => (item.id === id ? { ...item, read: true } : item))
    );
  }, []);

  const markAllRead = useCallback(() => {
    setNotifications((prev) =>
      prev.map((item) => ({ ...item, read: true }))
    );
  }, []);

  const clearAll = useCallback(() => {
    setNotifications([]);
  }, []);

  const unreadCount = useMemo(() => {
    return notifications.filter((item) => !item.read).length;
  }, [notifications]);

  const value = {
    notifications,
    unreadCount,
    addNotification,
    markRead,
    markAllRead,
    clearAll,
  };

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return ctx;
}

export default NotificationContext;
