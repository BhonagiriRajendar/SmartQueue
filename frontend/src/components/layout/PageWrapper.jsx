import React, { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import Navbar from './Navbar';

export default function PageWrapper({
  children,
  title,
  subtitle,
  actions,
}) {
  const { user } = useAuth();
  const location = useLocation();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Auto fallback title based on pathname if not explicitly passed
  const getDerivedTitle = () => {
    if (title) return title;
    const path = location.pathname;
    if (path.includes('/register')) return 'Register Patient';
    if (path.includes('/queue')) return 'Queue Management';
    if (path.includes('/tokens')) return 'Manage Tokens';
    if (path.includes('/users')) return 'User Administration';
    if (path.includes('/doctors')) return 'Doctor Management';
    if (path.includes('/departments')) return 'Departments';
    if (path.includes('/analytics')) return 'OPD Analytics';
    if (path.includes('/settings')) return 'Queue Settings';
    if (path.includes('/admin')) return 'Admin Overview';
    if (path.includes('/receptionist')) return 'Receptionist Desk';
    if (path.includes('/doctor')) return 'Doctor Consultation Desk';
    return 'Dashboard';
  };

  const displayTitle = getDerivedTitle();

  return (
    <div className="min-h-screen bg-surface-secondary flex">
      {/* Sidebar Navigation */}
      <Sidebar
        role={user?.role}
        isOpen={mobileSidebarOpen}
        onClose={() => setMobileSidebarOpen(false)}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Navbar */}
        <Navbar
          title={displayTitle}
          onMenuToggle={() => setMobileSidebarOpen(!mobileSidebarOpen)}
        />

        {/* Page Header (if title/subtitle or actions provided) */}
        {(displayTitle || subtitle || actions) && (
          <div className="bg-white border-b border-gray-100 px-4 sm:px-8 py-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h1 className="text-2xl font-black text-gray-900 tracking-tight">
                  {displayTitle}
                </h1>
                {subtitle && (
                  <p className="text-sm text-gray-500 mt-1 max-w-2xl leading-relaxed">
                    {subtitle}
                  </p>
                )}
              </div>
              {actions && (
                <div className="flex items-center gap-3 shrink-0">
                  {actions}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Scrollable Viewport */}
        <main className="flex-1 overflow-y-auto px-4 sm:px-8 py-6 max-w-7xl w-full mx-auto space-y-6">
          {children}
        </main>
      </div>
    </div>
  );
}
