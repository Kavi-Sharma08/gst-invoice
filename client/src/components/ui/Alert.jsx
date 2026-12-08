import React from 'react';
import { AlertCircle, CheckCircle2, Info, AlertTriangle } from 'lucide-react';

export function Alert({ variant = 'info', title, children, className = '' }) {
  const configs = {
    info: {
      bg: 'bg-[var(--info-bg)] border-[#C7D7FE] text-[var(--info)]',
      icon: <Info className="w-4 h-4 text-[var(--info)] shrink-0 mt-0.5" />
    },
    success: {
      bg: 'bg-[var(--success-bg)] border-[#ABEFC6] text-[var(--success)]',
      icon: <CheckCircle2 className="w-4 h-4 text-[var(--success)] shrink-0 mt-0.5" />
    },
    warning: {
      bg: 'bg-[var(--warning-bg)] border-[#FEDF89] text-[var(--warning)]',
      icon: <AlertTriangle className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" />
    },
    error: {
      bg: 'bg-[var(--danger-bg)] border-[#FECDCA] text-[var(--danger)]',
      icon: <AlertCircle className="w-4 h-4 text-[var(--danger)] shrink-0 mt-0.5" />
    }
  };

  const config = configs[variant] || configs.info;

  return (
    <div className={`flex items-start gap-2.5 p-3 rounded-lg border text-xs leading-relaxed ${config.bg} ${className}`}>
      {config.icon}
      <div className="flex-1">
        {title && <p className="font-semibold mb-0.5">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}

export default Alert;
