import React from 'react';
import hotToast, { Toaster } from 'react-hot-toast';

export function ToastContainer() {
  return (
    <Toaster
      position="top-right"
      reverseOrder={false}
      gutter={10}
      containerStyle={{
        top: 24,
        right: 24,
      }}
      toastOptions={{
        duration: 4000,
        className: 'rounded-xl shadow-card-lg border border-gray-100 text-sm font-medium text-gray-800 bg-white px-4 py-3',
        style: {
          maxWidth: '420px',
        },
        success: {
          iconTheme: {
            primary: '#10b981',
            secondary: '#ffffff',
          },
        },
        error: {
          duration: 5000,
          iconTheme: {
            primary: '#ef4444',
            secondary: '#ffffff',
          },
        },
      }}
    />
  );
}

export const toast = (message, options) => hotToast(message, options);

toast.success = (message, options) => {
  return hotToast.success(message, {
    ...options,
  });
};

toast.error = (message, options) => {
  return hotToast.error(message, {
    ...options,
  });
};

toast.info = (message, options) => {
  return hotToast(message, {
    icon: (
      <svg className="w-5 h-5 text-blue-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    ...options,
  });
};

toast.warning = (message, options) => {
  return hotToast(message, {
    icon: (
      <svg className="w-5 h-5 text-amber-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
      </svg>
    ),
    ...options,
  });
};

toast.loading = (message, options) => hotToast.loading(message, options);
toast.dismiss = (toastId) => hotToast.dismiss(toastId);
toast.promise = (promise, msgs, options) => hotToast.promise(promise, msgs, options);

export default toast;
