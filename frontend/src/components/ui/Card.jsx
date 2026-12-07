import React from 'react';

export function CardHeader({ title, subtitle, action, children, className = '' }) {
  if (!title && !subtitle && !action && !children) return null;

  return (
    <div className={`flex items-start justify-between gap-4 mb-4 ${className}`.trim()}>
      <div>
        {title && <h3 className="text-lg font-semibold text-gray-900 leading-tight">{title}</h3>}
        {subtitle && <p className="text-sm text-gray-500 mt-1">{subtitle}</p>}
        {children}
      </div>
      {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
    </div>
  );
}

export function CardBody({ children, className = '' }) {
  return <div className={className}>{children}</div>;
}

export function Card({
  title,
  subtitle,
  action,
  children,
  className = '',
  hover = false,
  compact = false,
  ...rest
}) {
  const baseClass = hover ? 'card-hover' : compact ? 'card-sm' : 'card';

  return (
    <div className={`${baseClass} ${className}`.trim()} {...rest}>
      <CardHeader title={title} subtitle={subtitle} action={action} />
      {children}
    </div>
  );
}

export function StatCard({
  icon,
  label,
  value,
  change,
  trend, // 'up' | 'down' | 'neutral'
  description,
  className = '',
  ...rest
}) {
  const getTrendColor = () => {
    if (trend === 'up') return 'text-emerald-600 bg-emerald-50';
    if (trend === 'down') return 'text-red-600 bg-red-50';
    return 'text-gray-600 bg-gray-50';
  };

  const getTrendIcon = () => {
    if (trend === 'up') {
      return (
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 10l7-7m0 0l7 7m-7-7v18" />
        </svg>
      );
    }
    if (trend === 'down') {
      return (
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 14l-7 7m0 0l-7-7m7 7V3" />
        </svg>
      );
    }
    return null;
  };

  return (
    <div className={`stat-card relative overflow-hidden ${className}`.trim()} {...rest}>
      <div className="flex items-center justify-between mb-2">
        <span className="stat-label">{label}</span>
        {icon && (
          <div className="w-10 h-10 rounded-xl bg-primary-50 text-primary-600 flex items-center justify-center shrink-0">
            {icon}
          </div>
        )}
      </div>

      <div className="flex items-baseline justify-between gap-2">
        <span className="stat-value">{value}</span>

        {change !== undefined && change !== null && (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${getTrendColor()}`}
          >
            {getTrendIcon()}
            <span>{change}</span>
          </span>
        )}
      </div>

      {description && <p className="text-xs text-gray-400 mt-2">{description}</p>}
    </div>
  );
}

export default Card;
