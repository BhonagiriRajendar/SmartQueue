import React from 'react';
import { getStatusLabel } from '../../utils/formatters';

const STATUS_CLASS_MAP = {
  WAITING: 'badge-waiting',
  APPROACHING: 'badge-approaching',
  CALLED: 'badge-called',
  IN_CONSULTATION: 'badge-consultation',
  COMPLETED: 'badge-completed',
  SKIPPED: 'badge-skipped',
  CANCELLED: 'badge-cancelled',
};

const VARIANT_CLASS_MAP = {
  blue: 'badge-blue',
  green: 'badge-green',
  yellow: 'badge-yellow',
  red: 'badge-red',
  purple: 'badge-purple',
  gray: 'badge-gray',
  teal: 'badge-teal',
};

export function Badge({
  status,
  variant,
  children,
  showDot = true,
  className = '',
  ...rest
}) {
  let badgeClass = 'badge-gray';

  if (status) {
    const key = String(status).toUpperCase();
    badgeClass = STATUS_CLASS_MAP[key] || 'badge-gray';
  } else if (variant) {
    badgeClass = VARIANT_CLASS_MAP[variant] || 'badge-gray';
  }

  const isPulsing = status && ['CALLED', 'IN_CONSULTATION', 'APPROACHING'].includes(String(status).toUpperCase());

  const label = children !== undefined ? children : status ? getStatusLabel(status) : '';

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${badgeClass} ${className}`.trim()} {...rest}>
      {showDot && (
        <span
          className={`w-1.5 h-1.5 mr-1.5 rounded-full bg-current shrink-0 ${
            isPulsing ? 'animate-pulse' : ''
          }`}
          aria-hidden="true"
        />
      )}
      <span>{label}</span>
    </span>
  );
}

export default Badge;
