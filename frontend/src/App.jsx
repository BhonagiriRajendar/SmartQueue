import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { SocketProvider } from './contexts/SocketContext';
import { NotificationProvider } from './contexts/NotificationContext';

const Login = lazy(() => import('./pages/Login'));
const AdminHome = lazy(() => import('./pages/AdminHome'));
const AdminAnalytics = lazy(() => import('./pages/AdminAnalytics'));
const QueueSettings = lazy(() => import('./pages/QueueSettings'));
const ReceptionDesk = lazy(() => import('./pages/ReceptionDesk'));
const DoctorDashboard = lazy(() => import('./pages/DoctorDashboard'));
const PatientTracking = lazy(() => import('./pages/PatientTracking'));
const WaitingRoom = lazy(() => import('./pages/WaitingRoom'));

function ProtectedRoute({ roles }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen grid place-items-center text-gray-500">Loading SmartQueue…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={`/${user.role}`} replace />;
  return <Outlet />;
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  return <Navigate to={user ? `/${user.role}` : '/login'} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <SocketProvider>
        <NotificationProvider>
          <BrowserRouter>
            <Suspense fallback={<div className="min-h-screen grid place-items-center text-gray-500">Loading SmartQueue…</div>}>
              <Routes>
                <Route path="/login" element={<Login />} />
                <Route path="/track" element={<PatientTracking />} />
                <Route path="/track/:qrSecret" element={<PatientTracking />} />
                <Route path="/display/:doctorId" element={<WaitingRoom />} />
                <Route element={<ProtectedRoute roles={['admin']} />}>
                  <Route path="/admin" element={<AdminHome />} />
                  <Route path="/admin/queue" element={<ReceptionDesk />} />
                  <Route path="/admin/analytics" element={<AdminAnalytics />} />
                  <Route path="/admin/settings" element={<QueueSettings />} />
                </Route>
                <Route element={<ProtectedRoute roles={['receptionist', 'admin']} />}>
                  <Route path="/receptionist" element={<ReceptionDesk />} />
                  <Route path="/receptionist/register" element={<ReceptionDesk />} />
                  <Route path="/receptionist/queue" element={<ReceptionDesk queueOnly />} />
                  <Route path="/receptionist/tokens" element={<ReceptionDesk queueOnly />} />
                </Route>
                <Route element={<ProtectedRoute roles={['doctor', 'admin']} />}>
                  <Route path="/doctor" element={<DoctorDashboard />} />
                </Route>
                <Route path="/" element={<HomeRedirect />} />
                <Route path="*" element={<HomeRedirect />} />
              </Routes>
            </Suspense>
            <Toaster position="top-right" toastOptions={{ duration: 3500 }} />
          </BrowserRouter>
        </NotificationProvider>
      </SocketProvider>
    </AuthProvider>
  );
}
