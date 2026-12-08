import React from 'react';

/**
 * Status badge for invoices matching the Invoices list styling.
 */
export function InvoiceStatusBadge({ status }) {
  const configs = {
    Paid: {
      dot: 'bg-[#067647]',
      badge: 'bg-[#ECFDF3] text-[#067647] border-[#ABEFC6]',
    },
    Issued: {
      dot: 'bg-[#3538CD]',
      badge: 'bg-[#EEF4FF] text-[#3538CD] border-[#C7D7FE]',
    },
    Draft: {
      dot: 'bg-[#98A2B3]',
      badge: 'bg-[#F2F4F7] text-[#475467] border-[#E4E7EC]',
    },
    Cancelled: {
      dot: 'bg-[#B42318]',
      badge: 'bg-[#FEF3F2] text-[#B42318] border-[#FECDCA]',
    },
    Archived: {
      dot: 'bg-[#98A2B3]',
      badge: 'bg-[#F2F4F7] text-[#475467] border-[#E4E7EC]',
    },
  };

  const c = configs[status] || configs.Draft;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium border ${c.badge}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${c.dot}`} aria-hidden="true" />
      <span>{status || 'Draft'}</span>
    </span>
  );
}

export default InvoiceStatusBadge;

