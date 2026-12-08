import React from 'react';

/**
 * Glide-inspired Status and Tag Badge
 */
export function Badge({ children, variant = 'default', size = 'sm', className = '', withDot = false }) {
  const variants = {
    default: 'bg-[var(--surface-hover)] text-[var(--foreground)] border-[var(--border)]',
    success: 'bg-[var(--success-bg)] text-[var(--success)] border-[#ABEFC6]',
    warning: 'bg-[var(--warning-bg)] text-[var(--warning)] border-[#FEDF89]',
    info: 'bg-[var(--info-bg)] text-[var(--info)] border-[#C7D7FE]',
    accent: 'bg-[var(--accent-soft-bg)] text-[var(--accent-soft-text)] border-[#C7D7FE]',
    purple: 'bg-[var(--accent-soft-bg)] text-[var(--accent-soft-text)] border-[#C7D7FE]',
    neutral: 'bg-[#F2F4F7] text-[#475467] border-[#E4E7EC]',
    danger: 'bg-[var(--danger-bg)] text-[var(--danger)] border-[#FECDCA]'
  };

  const dots = {
    default: 'bg-[var(--muted)]',
    success: 'bg-[var(--success)]',
    warning: 'bg-[var(--warning)]',
    info: 'bg-[var(--info)]',
    accent: 'bg-[var(--accent)]',
    purple: 'bg-[var(--accent)]',
    neutral: 'bg-[#98A2B3]',
    danger: 'bg-[var(--danger)]'
  };

  const sizes = {
    xs: 'text-[10px] px-2 py-0.5 font-medium gap-1',
    sm: 'text-[11px] px-2.5 py-0.5 font-medium gap-1.5',
    md: 'text-xs px-3 py-1 font-semibold gap-1.5'
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border ${variants[variant] || variants.default} ${
        sizes[size] || sizes.sm
      } ${className}`}
    >
      {withDot && (
        <span className={`w-1.5 h-1.5 rounded-full ${dots[variant] || dots.default}`} aria-hidden="true" />
      )}
      <span>{children}</span>
    </span>
  );
}

export function InvoiceStatusBadge({ status, size = 'sm' }) {
  switch (status) {
    case 'Paid':
      return <Badge variant="success" size={size} withDot>Paid</Badge>;
    case 'Issued':
      return <Badge variant="warning" size={size} withDot>Issued</Badge>;
    case 'Pending':
      return <Badge variant="warning" size={size} withDot>Pending</Badge>;
    case 'Draft':
      return <Badge variant="neutral" size={size} withDot>Draft</Badge>;
    case 'Cancelled':
      return <Badge variant="danger" size={size} withDot>Cancelled</Badge>;
    default:
      return <Badge variant="default" size={size} withDot>{status || 'Draft'}</Badge>;
  }
}

export default Badge;
