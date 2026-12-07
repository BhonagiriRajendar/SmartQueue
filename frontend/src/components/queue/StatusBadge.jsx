import React from 'react';
import {
  ClockIcon,
  BellAlertIcon,
  MegaphoneIcon,
  UserIcon,
  CheckCircleIcon,
  ForwardIcon,
  XCircleIcon,
} from '@heroicons/react/24/outline';
import { getStatusLabel } from '../../utils/formatters';

const STATUS_CONFIG = {
  WAITING: {
    label: 'Waiting',
    badgeClass: 'badge-waiting',
    icon: ClockIcon,
    iconColor: 'text-amber-600',
  },
  APPROACHING: {
    label: 'Approaching',
    badgeClass: 'badge-approaching',
    icon: BellAlertIcon,
    iconColor: 'text-purple-600',
  },
  CALLED: {
    label: 'Called',
    badgeClass: 'badge-called',
    icon: MegaphoneIcon,
    iconColor: 'text-blue-600',
  },
  IN_CONSULTATION: {
    label: 'In Consultation',
    badgeClass: 'badge-consultation',
    icon: UserIcon,
    iconColor: 'text-emerald-600',
  },
  COMPLETED: {
    label: 'Completed',
    badgeClass: 'badge-completed',
    icon: CheckCircleIcon,
    iconColor: 'text-gray-500',
  },
  SKIPPED: {
    label: 'Skipped',
    badgeClass: 'badge-skipped',
    icon: ForwardIcon,
    iconColor: 'text-red-600',
  },
  CANCELLED: {
    label: 'Cancelled',
    badgeClass: 'badge-cancelled',
    icon: XCircleIcon,
    iconColor: 'text-gray-400',
  },
};

const SIZE_CONFIG = {
  sm: {
    container: 'px-2 py-0.5 text-xs gap-1',
    icon: 'w-3.5 h-3.5',
  },
  md: {
    container: 'px-2.5 py-1 text-xs gap-1.5',
    icon: 'w-4 h-4',
  },
  lg: {
    container: 'px-3.5 py-1.5 text-sm gap-2',
    icon: 'w-5 h-5',
  },
};

export function StatusBadge({
  status,
  size = 'md',
  showIcon = true,
  children,
  className = '',
}) {
  const normalizedStatus = String(status || 'WAITING').toUpperCase();
  const config = STATUS_CONFIG[normalizedStatus] || STATUS_CONFIG.WAITING;
  const sizeStyle = SIZE_CONFIG[size] || SIZE_CONFIG.md;
  const IconComponent = config.icon;

  const label = children !== undefined ? children : getStatusLabel(normalizedStatus);
  const isActive = ['CALLED', 'IN_CONSULTATION'].includes(normalizedStatus);

  return (
    <span
      className={`inline-flex items-center rounded-full font-medium transition-colors ${config.badgeClass} ${sizeStyle.container} ${className}`.trim()}
    >
      {showIcon && IconComponent && (
        <IconComponent
          className={`${sizeStyle.icon} ${config.iconColor} ${isActive ? 'animate-pulse' : ''} shrink-0`}
          aria-hidden="true"
        />
      )}
      <span>{label}</span>
    </span>
  );
}

export default StatusBadge;
