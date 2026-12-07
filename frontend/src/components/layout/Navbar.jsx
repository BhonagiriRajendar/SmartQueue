import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useNotifications } from '../../contexts/NotificationContext';
import {
  Bars3Icon,
  BellIcon,
  CheckCircleIcon,
  ExclamationCircleIcon,
  InformationCircleIcon,
} from '@heroicons/react/24/outline';

export default function Navbar({ onMenuToggle, title = 'Dashboard' }) {
  const { user } = useAuth();
  const { notifications, unreadCount, markAllRead } = useNotifications();
  const [showNotifications, setShowNotifications] = useState(false);

  const dropdownRef = useRef(null);

  // Close notification popover on outside click
  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setShowNotifications(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const getInitials = (name) => {
    if (!name) return 'U';
    return name
      .split(' ')
      .map((n) => n[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  };

  const getNotificationIcon = (type) => {
    switch (type) {
      case 'priority':
        return <ExclamationCircleIcon className="w-4 h-4 text-amber-500" />;
      case 'delay':
        return <InformationCircleIcon className="w-4 h-4 text-blue-500" />;
      default:
        return <CheckCircleIcon className="w-4 h-4 text-emerald-500" />;
    }
  };

  return (
    <header className="sticky top-0 z-10 bg-white/95 backdrop-blur-md border-b border-gray-200 px-4 sm:px-6 py-3.5 transition-shadow">
      <div className="flex items-center justify-between">
        {/* Left Side: Hamburger (mobile) + Page Title */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onMenuToggle}
            className="lg:hidden p-2 rounded-xl text-gray-500 hover:text-gray-700 hover:bg-gray-100 focus:outline-none"
            aria-label="Toggle navigation sidebar"
          >
            <Bars3Icon className="w-6 h-6" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-gray-900 tracking-tight">{title}</h1>
          </div>
        </div>

        {/* Right Side: Notifications & User Profile */}
        <div className="flex items-center gap-3 sm:gap-4">
          {/* Notification Bell Dropdown */}
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setShowNotifications(!showNotifications)}
              className="relative p-2 rounded-xl text-gray-500 hover:text-gray-700 hover:bg-gray-100 transition focus:outline-none"
              aria-label="View notifications"
            >
              <BellIcon className="w-6 h-6" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white shadow-sm ring-2 ring-white">
                  {unreadCount}
                </span>
              )}
            </button>

            {/* Notification Menu */}
            {showNotifications && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-white shadow-2xl border border-gray-100 py-3 z-50 animate-fade-in">
                <div className="px-4 py-2 border-b border-gray-100 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-gray-900">Notifications</h3>
                    <p className="text-xs text-gray-400">Queue & OPD hospital alerts</p>
                  </div>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="text-xs font-semibold text-primary-600 hover:text-primary-700"
                    >
                      Mark all read
                    </button>
                  )}
                </div>

                <div className="divide-y divide-gray-50 max-h-80 overflow-y-auto scrollbar-thin">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center text-xs text-gray-400">
                      No notifications at this time
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`p-3.5 hover:bg-gray-50 transition flex items-start gap-3 ${
                          !n.read ? 'bg-primary-50/30' : ''
                        }`}
                      >
                        <div className="p-1.5 rounded-lg bg-gray-100 shrink-0 mt-0.5">
                          {getNotificationIcon(n.type)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <p className="text-xs font-bold text-gray-800 truncate">{n.title}</p>
                            <span className="text-[10px] text-gray-400 shrink-0">{new Date(n.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
                          </div>
                          <p className="text-xs text-gray-600 mt-0.5 leading-relaxed">
                            {n.message}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="px-4 pt-2 pb-1 border-t border-gray-100 text-center">
                  <span className="text-[11px] text-gray-400">SmartQueue Hospital Notification Engine</span>
                </div>
              </div>
            )}
          </div>

          <div className="h-6 w-px bg-gray-200 hidden sm:block" />

          {/* User profile avatar & role */}
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl gradient-primary text-white flex items-center justify-center font-bold text-xs shadow-sm">
              {getInitials(user?.name)}
            </div>
            <div className="hidden sm:block text-left">
              <p className="text-xs font-bold text-gray-900 leading-tight">
                {user?.name || 'Staff User'}
              </p>
              <span className="badge badge-teal text-[10px] uppercase font-bold py-0.5 px-2 mt-0.5">
                {user?.role || 'Guest'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
