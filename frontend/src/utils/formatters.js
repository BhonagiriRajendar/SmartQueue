/**
 * SmartQueue Formatting Utilities
 * Standard formatters for dates, times, queue statuses, durations, and tokens.
 */

/**
 * Format a date string or timestamp into '29 Nov 2026'
 * @param {string|number|Date} date
 * @returns {string}
 */
export function formatDate(date) {
  if (!date) return '-';
  const d = new Date(date);
  if (isNaN(d.getTime())) return '-';

  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

/**
 * Format a date string or timestamp into '2:30 PM'
 * @param {string|number|Date} date
 * @returns {string}
 */
export function formatTime(date) {
  if (!date) return '-';
  const d = new Date(date);
  if (isNaN(d.getTime())) return '-';

  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

/**
 * Format a date string or timestamp into '29 Nov 2026, 2:30 PM'
 * @param {string|number|Date} date
 * @returns {string}
 */
export function formatDateTime(date) {
  if (!date) return '-';
  const d = new Date(date);
  if (isNaN(d.getTime())) return '-';
  return `${formatDate(d)}, ${formatTime(d)}`;
}

/**
 * Format a duration in seconds into '5 min', '1h 20m', etc.
 * @param {number} seconds
 * @returns {string}
 */
export function formatDuration(seconds) {
  if (seconds === null || seconds === undefined || isNaN(seconds) || Number(seconds) < 0) {
    return '0 min';
  }

  const sec = Math.round(Number(seconds));
  if (sec < 60) {
    return `${sec}s`;
  }

  const totalMinutes = Math.floor(sec / 60);
  const hours = Math.floor(totalMinutes / 60);
  const remainingMinutes = totalMinutes % 60;

  if (hours > 0) {
    return remainingMinutes > 0 ? `${hours}h ${remainingMinutes}m` : `${hours}h`;
  }

  return `${totalMinutes} min`;
}

/**
 * Format estimated wait time in minutes into '~X min', '~Xh Ym', or 'Your turn now'
 * @param {number|null} minutes
 * @returns {string}
 */
export function formatEstimate(minutes) {
  if (minutes === null || minutes === undefined || isNaN(minutes)) {
    return 'Calculating...';
  }

  const numMins = Math.round(Number(minutes));
  if (numMins <= 0) {
    return 'Your turn now';
  }

  if (numMins < 60) {
    return `~${numMins} min`;
  }

  const hours = Math.floor(numMins / 60);
  const remainingMins = numMins % 60;

  if (remainingMins > 0) {
    return `~${hours}h ${remainingMins}m`;
  }

  return `~${hours}h`;
}

/**
 * Get human-readable label for queue status
 * @param {string} status
 * @returns {string}
 */
export function getStatusLabel(status) {
  if (!status) return '-';

  const statusMap = {
    WAITING: 'Waiting',
    APPROACHING: 'Approaching',
    CALLED: 'Called',
    IN_CONSULTATION: 'In Consultation',
    COMPLETED: 'Completed',
    SKIPPED: 'Skipped',
    CANCELLED: 'Cancelled',
  };

  const key = String(status).toUpperCase();
  if (statusMap[key]) {
    return statusMap[key];
  }

  return String(status)
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

/**
 * Get CSS badge class for queue status
 * @param {string} status
 * @returns {string}
 */
export function getStatusColor(status) {
  if (!status) return 'badge-gray';

  const colorMap = {
    WAITING: 'badge-waiting',
    APPROACHING: 'badge-approaching',
    CALLED: 'badge-called',
    IN_CONSULTATION: 'badge-consultation',
    COMPLETED: 'badge-completed',
    SKIPPED: 'badge-skipped',
    CANCELLED: 'badge-cancelled',
  };

  return colorMap[String(status).toUpperCase()] || 'badge-gray';
}

/**
 * Get human-readable priority label
 * @param {boolean|number|string} priority
 * @param {string} [category]
 * @returns {string}
 */
export function getPriorityLabel(priority, category) {
  const isElevated =
    priority === true ||
    Number(priority) > 0 ||
    (typeof priority === 'string' && priority.toLowerCase() !== 'normal' && priority.trim() !== '');

  if (!isElevated) {
    return 'Normal';
  }

  if (category && typeof category === 'string' && category.trim()) {
    const formatted = category
      .split(/[_-\s]+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(' ');
    return `Priority — ${formatted}`;
  }

  return 'Priority';
}

/**
 * Format a token number padded to 3 digits: '001', '042', '125'
 * @param {number|string} num
 * @returns {string}
 */
export function formatTokenNumber(num) {
  if (num === null || num === undefined || num === '') {
    return '---';
  }

  const parsed = Number(num);
  if (!isNaN(parsed)) {
    return String(parsed).padStart(3, '0');
  }

  return String(num);
}

/**
 * Format a relative time string: 'just now', '2 min ago', '3h ago'
 * @param {string|number|Date} date
 * @returns {string}
 */
export function timeAgo(date) {
  if (!date) return '-';
  const d = new Date(date);
  if (isNaN(d.getTime())) return '-';

  const seconds = Math.floor((Date.now() - d.getTime()) / 1000);

  if (seconds < 15) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;

  return formatDate(date);
}
