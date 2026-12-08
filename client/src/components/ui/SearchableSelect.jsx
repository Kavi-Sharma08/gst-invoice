import {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
  useId,
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, Check, X, Loader2 } from 'lucide-react';

/**
 * Reusable portal-based SearchableSelect (combobox) component.
 * - Renders menu in document.body portal to avoid clipping by overflow/sticky containers
 * - Automatically flips upward when near the bottom of the viewport
 * - Full keyboard navigation (ArrowUp, ArrowDown, Home, End, Enter, Escape)
 * - Constrains rendered options to maxVisibleOptions for smooth performance on large lists
 */
export function SearchableSelect({
  id,
  value,
  onChange,
  onBlur,
  options = [],
  placeholder = 'Select an option',
  searchPlaceholder = 'Search...',
  emptyMessage = 'No matching options',
  loading = false,
  clearable = false,
  disabled = false,
  error = false,
  className = '',
  zIndex = 60,
  maxVisibleOptions = 100,
  ariaLabel,
}) {
  const generatedId = useId();
  const controlId = id || generatedId;
  const listboxId = `${controlId}-listbox`;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [coords, setCoords] = useState({
    top: 0,
    left: 0,
    width: 220,
    openUpward: false,
    maxHeight: 240,
  });

  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const searchInputRef = useRef(null);
  const listRef = useRef(null);

  const normalizedOptions = useMemo(
    () =>
      (options || []).map((opt) => {
        if (opt !== null && typeof opt === 'object') {
          return {
            value: opt.value,
            label: String(opt.label ?? opt.value ?? ''),
            keywords: opt.keywords ? String(opt.keywords) : '',
            disabled: Boolean(opt.disabled),
          };
        }
        return {
          value: opt,
          label: String(opt),
          keywords: '',
          disabled: false,
        };
      }),
    [options]
  );

  const selectedOption = useMemo(
    () =>
      normalizedOptions.find(
        (opt) => String(opt.value) === String(value ?? '')
      ) || null,
    [normalizedOptions, value]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return normalizedOptions;
    return normalizedOptions.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.keywords.toLowerCase().includes(q) ||
        String(opt.value).toLowerCase().includes(q)
    );
  }, [normalizedOptions, query]);

  const visibleOptions = useMemo(
    () => filteredOptions.slice(0, maxVisibleOptions),
    [filteredOptions, maxVisibleOptions]
  );

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const viewportH = window.innerHeight;
    const viewportW = window.innerWidth;
    const estimatedMenuHeight = 290;
    const spaceBelow = viewportH - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const openUpward = spaceBelow < estimatedMenuHeight && spaceAbove > spaceBelow;
    const availableSpace = openUpward ? spaceAbove : spaceBelow;
    const maxListHeight = Math.max(120, Math.min(240, availableSpace - 56));
    const width = Math.max(rect.width, 180);
    const left = Math.max(8, Math.min(rect.left, viewportW - width - 8));

    setCoords({
      top: openUpward ? rect.top - 4 : rect.bottom + 4,
      left,
      width,
      openUpward,
      maxHeight: maxListHeight,
    });
  }, []);

  const openMenu = useCallback(() => {
    if (disabled) return;
    updatePosition();
    setQuery('');
    const idx = normalizedOptions.findIndex(
      (opt) => String(opt.value) === String(value ?? '')
    );
    setActiveIndex(idx >= 0 ? Math.min(idx, maxVisibleOptions - 1) : 0);
    setOpen(true);
  }, [disabled, updatePosition, normalizedOptions, value, maxVisibleOptions]);

  const closeMenu = useCallback(() => {
    setOpen(false);
    setQuery('');
    onBlur?.();
  }, [onBlur]);

  const handleSelect = useCallback(
    (opt) => {
      if (!opt || opt.disabled) return;
      onChange?.(opt.value);
      setOpen(false);
      setQuery('');
      triggerRef.current?.focus();
    },
    [onChange]
  );

  // Focus search input on open
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 10);
    return () => clearTimeout(t);
  }, [open]);

  // Reposition on scroll/resize while open
  useEffect(() => {
    if (!open) return;
    const onScrollOrResize = () => updatePosition();
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open, updatePosition]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handleOutside = (e) => {
      if (
        triggerRef.current?.contains(e.target) ||
        menuRef.current?.contains(e.target)
      ) {
        return;
      }
      closeMenu();
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open, closeMenu]);

  // Keep activeIndex in bounds when query changes
  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  // Scroll highlighted option into view
  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.children[activeIndex];
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, open]);

  const handleKeyDown = (e) => {
    if (!open) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
        e.preventDefault();
        openMenu();
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeMenu();
      triggerRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) =>
        visibleOptions.length ? (prev + 1) % visibleOptions.length : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        visibleOptions.length
          ? (prev - 1 + visibleOptions.length) % visibleOptions.length
          : 0
      );
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveIndex(Math.max(0, visibleOptions.length - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (visibleOptions[activeIndex]) {
        handleSelect(visibleOptions[activeIndex]);
      }
    } else if (e.key === 'Tab') {
      closeMenu();
    }
  };

  const hasValue =
    value !== undefined && value !== null && String(value) !== '';

  return (
    <div className="relative w-full">
      <button
        ref={triggerRef}
        id={controlId}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={handleKeyDown}
        className={[
          'h-10 w-full rounded-lg border px-3 flex items-center justify-between gap-2 text-left text-sm font-normal bg-surface transition-colors',
          'focus:outline-none focus:ring-2 focus:ring-accent focus:border-accent',
          disabled
            ? 'opacity-50 cursor-not-allowed bg-[var(--surface-recessed)] text-muted'
            : 'cursor-pointer hover:border-[var(--ring-muted)]',
          error ? 'border-danger' : 'border-border',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <span
          className={`truncate ${
            selectedOption ? 'text-text' : 'text-faint'
          }`}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <span className="flex items-center gap-1 shrink-0 text-muted">
          {clearable && hasValue && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Clear selection"
              onClick={(e) => {
                e.stopPropagation();
                onChange?.('');
              }}
              className="p-0.5 rounded hover:bg-surface-hover hover:text-text"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 transition-transform duration-150 ${
              open ? 'rotate-180' : ''
            }`}
          />
        </span>
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              top: coords.openUpward ? undefined : `${coords.top}px`,
              bottom: coords.openUpward
                ? `${window.innerHeight - coords.top}px`
                : undefined,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              zIndex,
            }}
            className="rounded-lg border border-border bg-surface shadow-[var(--shadow-elevated)] overflow-hidden"
            onKeyDown={handleKeyDown}
          >
            {/* Sticky Search Input */}
            <div className="p-2 border-b border-border bg-surface flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-muted shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="w-full text-xs text-text bg-transparent placeholder:text-faint focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="text-muted hover:text-text cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Scrollable Options List */}
            <ul
              ref={listRef}
              id={listboxId}
              role="listbox"
              style={{ maxHeight: `${coords.maxHeight}px` }}
              className="overflow-y-auto py-1 text-sm"
            >
              {loading ? (
                <li className="px-3 py-4 text-xs text-muted flex items-center justify-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Loading…</span>
                </li>
              ) : visibleOptions.length === 0 ? (
                <li className="px-3 py-4 text-xs text-muted text-center">
                  {emptyMessage}
                </li>
              ) : (
                visibleOptions.map((opt, idx) => {
                  const isSelected = String(opt.value) === String(value ?? '');
                  const isActive = idx === activeIndex;
                  return (
                    <li
                      key={`${String(opt.value)}-${idx}`}
                      role="option"
                      aria-selected={isSelected}
                      aria-disabled={opt.disabled}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelect(opt);
                      }}
                      className={[
                        'px-3 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors',
                        opt.disabled
                          ? 'opacity-40 cursor-not-allowed'
                          : isActive
                          ? 'bg-surface-hover text-text'
                          : 'text-text hover:bg-surface-hover',
                        isSelected ? 'font-medium text-accent' : '',
                      ].join(' ')}
                    >
                      <span className="truncate">{opt.label}</span>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-accent shrink-0" />
                      )}
                    </li>
                  );
                })
              )}
            </ul>

            {filteredOptions.length > maxVisibleOptions && (
              <div className="px-3 py-1.5 border-t border-border bg-bg text-[11px] text-muted">
                Showing first {maxVisibleOptions} of {filteredOptions.length} — type to filter
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}

export default SearchableSelect;
