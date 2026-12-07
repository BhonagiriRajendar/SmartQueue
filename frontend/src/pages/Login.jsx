import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import toast from 'react-hot-toast';
import {
  EyeIcon,
  EyeSlashIcon,
  SparklesIcon,
  ShieldCheckIcon,
  ClockIcon,
  QrCodeIcon,
  TvIcon,
  HeartIcon,
} from '@heroicons/react/24/outline';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  const validate = () => {
    const errs = {};
    if (!email.trim()) {
      errs.email = 'Email address is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errs.email = 'Please enter a valid email address';
    }

    if (!password) {
      errs.password = 'Password is required';
    } else if (password.length < 6) {
      errs.password = 'Password must be at least 6 characters';
    }
    return errs;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationErrors = validate();
    setErrors(validationErrors);

    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    setLoading(true);
    try {
      const user = await login(email.trim(), password);
      toast.success(`Welcome back, ${user?.name || 'Staff Member'}!`);

      // Role-based redirect
      const role = user?.role;
      if (role === 'admin') {
        navigate('/admin');
      } else if (role === 'receptionist') {
        navigate('/receptionist');
      } else if (role === 'doctor') {
        navigate('/doctor');
      } else {
        navigate('/');
      }
    } catch (err) {
      const message =
        err?.response?.data?.message ||
        err?.message ||
        'Authentication failed. Please verify your credentials.';
      toast.error(message);
      setErrors({ form: message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface-secondary flex flex-col justify-center py-6 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden shadow-2xl bg-white border border-gray-100">
        
        {/* Left Panel: Hospital Branding */}
        <div className="lg:col-span-5 gradient-hero p-8 lg:p-12 text-white flex flex-col justify-between relative overflow-hidden">
          {/* Subtle decorative circles */}
          <div className="absolute -top-16 -right-16 w-56 h-56 rounded-full bg-white/10 blur-2xl pointer-events-none" />
          <div className="absolute -bottom-16 -left-16 w-56 h-56 rounded-full bg-teal-400/20 blur-2xl pointer-events-none" />

          <div>
            {/* Logo */}
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center shadow-inner border border-white/30">
                <HeartIcon className="w-7 h-7 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-2xl font-black tracking-tight text-white">SmartQueue</span>
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-teal-300 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-teal-400"></span>
                  </span>
                </div>
                <p className="text-xs text-blue-100 font-medium tracking-wide">CLINICAL QUEUE INTELLIGENCE</p>
              </div>
            </div>

            {/* Headline */}
            <div className="mt-10 space-y-3">
              <h1 className="text-3xl font-extrabold text-white leading-snug">
                Patient-first queue orchestration for modern healthcare.
              </h1>
              <p className="text-sm text-blue-100/90 leading-relaxed">
                Streamline OPD flow, reduce crowd congestion, and empower patients with transparent real-time wait times.
              </p>
            </div>

            {/* Feature Highlights */}
            <div className="mt-8 space-y-4">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-white/15 backdrop-blur-sm shrink-0">
                  <QrCodeIcon className="w-5 h-5 text-teal-300" />
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-white">Contactless QR Tracking</h4>
                  <p className="text-xs text-blue-100/80">Patients monitor live status on mobile without registration apps.</p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-white/15 backdrop-blur-sm shrink-0">
                  <SparklesIcon className="w-5 h-5 text-amber-300" />
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-white">Smart Priority Triage</h4>
                  <p className="text-xs text-blue-100/80">Automatic prioritisation for seniors, pregnant mothers, and PwD.</p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-white/15 backdrop-blur-sm shrink-0">
                  <ShieldCheckIcon className="w-5 h-5 text-emerald-300" />
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-white">Doctor Control & Analytics</h4>
                  <p className="text-xs text-blue-100/80">One-click consultations, queue pause alerts, and OPD audits.</p>
                </div>
              </div>
            </div>
          </div>

          {/* Footer note */}
          <div className="mt-10 pt-6 border-t border-white/15 text-xs text-blue-100/70 flex items-center justify-between">
            <span>Hospital OPD System v1.0</span>
            <span className="flex items-center gap-1">
              <ClockIcon className="w-3.5 h-3.5" /> High Availability
            </span>
          </div>
        </div>

        {/* Right Panel: White Login Form Card */}
        <div className="lg:col-span-7 p-8 lg:p-12 flex flex-col justify-between bg-white">
          <div className="max-w-md w-full mx-auto">
            <div>
              <h2 className="text-2xl font-bold text-gray-900 tracking-tight">Staff Portal Sign In</h2>
              <p className="text-sm text-gray-500 mt-1">
                Enter your credentials to manage queues, consultations, and OPD records.
              </p>
            </div>

            {/* General form error alert */}
            {errors.form && (
              <div className="mt-4 p-3 bg-red-50 text-red-700 text-xs rounded-xl border border-red-200">
                {errors.form}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
              {/* Email Field */}
              <div>
                <label className="label" htmlFor="email">
                  Staff Email Address
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@hospital.org"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errors.email) setErrors((prev) => ({ ...prev, email: null }));
                  }}
                  className={`input ${errors.email ? 'input-error' : ''}`}
                />
                {errors.email && <p className="error-text">{errors.email}</p>}
              </div>

              {/* Password Field */}
              <div>
                <div className="flex items-center justify-between">
                  <label className="label" htmlFor="password">
                    Password
                  </label>
                  <span className="text-xs text-gray-400">Demo accounts are listed in README</span>
                </div>
                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errors.password) setErrors((prev) => ({ ...prev, password: null }));
                    }}
                    className={`input pr-11 ${errors.password ? 'input-error' : ''}`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600 focus:outline-none"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? (
                      <EyeSlashIcon className="w-5 h-5" />
                    ) : (
                      <EyeIcon className="w-5 h-5" />
                    )}
                  </button>
                </div>
                {errors.password && <p className="error-text">{errors.password}</p>}
              </div>

              {/* Sign In Button */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="btn btn-primary w-full shadow-md py-3 text-sm font-semibold rounded-xl"
                >
                  {loading ? (
                    <span className="inline-flex items-center gap-2">
                      <span className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                      Authenticating...
                    </span>
                  ) : (
                    'Sign In to Dashboard'
                  )}
                </button>
              </div>
            </form>

            {/* Quick Access Section */}
            <div className="mt-8 pt-6 border-t border-gray-100">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">
                Public & Quick Access
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Track Queue Card */}
                <Link
                  to="/track"
                  className="group p-3 rounded-xl border border-gray-200 bg-gray-50/60 hover:bg-primary-50/50 hover:border-primary-200 transition-all flex items-start gap-3"
                >
                  <div className="p-2 rounded-lg bg-white shadow-sm text-primary-600 group-hover:scale-105 transition-transform">
                    <QrCodeIcon className="w-5 h-5" />
                  </div>
                  <div>
                    <h5 className="text-xs font-bold text-gray-800 group-hover:text-primary-700">
                      Track Queue
                    </h5>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      No login needed. Live status & wait times.
                    </p>
                  </div>
                </Link>

                {/* Waiting Room TV Display */}
                <Link
                  to="/display/1"
                  className="group p-3 rounded-xl border border-gray-200 bg-gray-50/60 hover:bg-teal-50/50 hover:border-teal-200 transition-all flex items-start gap-3"
                >
                  <div className="p-2 rounded-lg bg-white shadow-sm text-teal-600 group-hover:scale-105 transition-transform">
                    <TvIcon className="w-5 h-5" />
                  </div>
                  <div>
                    <h5 className="text-xs font-bold text-gray-800 group-hover:text-teal-700">
                      Waiting Room TV
                    </h5>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      Full-screen display for OPD waiting lobby.
                    </p>
                  </div>
                </Link>
              </div>
            </div>
          </div>

          {/* Compliance & Help info */}
          <div className="mt-8 text-center text-xs text-gray-400">
            SmartQueue Hospital Management System • Secured with JWT & Role-Based Access
          </div>
        </div>

      </div>
    </div>
  );
}
