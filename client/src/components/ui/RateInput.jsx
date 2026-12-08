import React from 'react';

/**
 * Shared RateInput component used identically across Product forms and Invoice forms.
 * - Preserves raw editable string while typing (never inserts leading zeros or formats on keystroke)
 * - Supports decimal values (100, 125.50, 9999.99) and comma-formatted pastes (1,250.50)
 * - Consistent height, border, focus ring, error state, and ₹ prefix
 */
export const RateInput = React.forwardRef(function RateInput(
  {
    id,
    name,
    value,
    onChange,
    onBlur,
    placeholder = 'Enter rate',
    error = false,
    disabled = false,
    className = '',
    ...props
  },
  ref
) {
  const stringValue = value === undefined || value === null ? '' : String(value);

  const handleChange = (e) => {
    const cleaned = e.target.value.replace(/,/g, '');
    if (cleaned === '' || /^\d*\.?\d{0,4}$/.test(cleaned)) {
      onChange?.(cleaned);
    }
  };

  return (
    <div
      className={[
        'flex h-10 w-full rounded-lg border bg-surface overflow-hidden transition-colors',
        disabled
          ? 'opacity-50 bg-[var(--surface-recessed)] cursor-not-allowed'
          : 'hover:border-[var(--ring-muted)] focus-within:ring-2 focus-within:ring-accent focus-within:border-accent',
        error ? 'border-danger' : 'border-border',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <span
        aria-hidden="true"
        className="flex items-center px-2.5 text-sm font-medium text-muted border-r border-border bg-bg shrink-0 select-none"
      >
        ₹
      </span>
      <input
        ref={ref}
        id={id}
        name={name}
        type="text"
        inputMode="decimal"
        disabled={disabled}
        value={stringValue}
        placeholder={placeholder}
        onChange={handleChange}
        onBlur={onBlur}
        className="min-w-0 flex-1 h-full px-2.5 text-sm font-normal text-text bg-transparent placeholder:text-faint focus:outline-none text-right tabular-nums disabled:cursor-not-allowed"
        {...props}
      />
    </div>
  );
});

export default RateInput;
