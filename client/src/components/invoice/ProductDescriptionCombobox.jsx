import {
  useState,
  useEffect,
  useRef,
  useCallback,
} from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Package } from 'lucide-react';
import { productsApi } from '../../api/products.api';
import { useDebounce } from '../../utils/useDebounce';
import { formatCurrency } from '../../utils/currency';

/**
 * Autocomplete Description input backed by the authenticated user's MongoDB Products & Services catalog.
 * - Opens on focus and filters via debounced GET /api/v1/products?search=...&limit=20
 * - Renders in a document.body portal with automatic upward flip near the bottom of the viewport
 * - Supports keyboard navigation (ArrowUp/ArrowDown/Enter/Escape) while preserving custom free-text entry
 */
export function ProductDescriptionCombobox({
  id,
  value = '',
  onChange,
  onSelectProduct,
  error,
  placeholder = 'Enter product or service description',
  rows = 1,
  autoResize = false,
  inputRef,
}) {
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState(false);
  // -1 means user is typing freely without highlighting a dropdown item
  const [activeIndex, setActiveIndex] = useState(-1);
  const [coords, setCoords] = useState({
    top: 0,
    left: 0,
    width: 300,
    openUpward: false,
    maxHeight: 240,
  });

  const localRef = useRef(null);
  const menuRef = useRef(null);
  const listRef = useRef(null);
  const abortRef = useRef(null);
  const textareaElRef = inputRef || localRef;

  // Use first line as search query when multiline description was populated
  const searchQuery = String(value || '').split('\n')[0].trim();
  const debouncedQuery = useDebounce(searchQuery, 250);

  const updatePosition = useCallback(() => {
    const el = textareaElRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const viewportH = window.innerHeight;
    const viewportW = window.innerWidth;
    const spaceBelow = viewportH - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const openUpward = spaceBelow < 230 && spaceAbove > spaceBelow;
    const availableSpace = openUpward ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(120, Math.min(240, availableSpace - 16));
    const width = Math.max(rect.width, Math.min(420, viewportW - 16));
    const left = Math.max(8, Math.min(rect.left, viewportW - width - 8));

    setCoords({
      top: openUpward ? rect.top - 4 : rect.bottom + 4,
      left,
      width,
      openUpward,
      maxHeight,
    });
  }, [textareaElRef]);

  // Auto-resize height when autoResize is enabled
  useEffect(() => {
    if (!autoResize) return;
    const el = textareaElRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value, autoResize, textareaElRef]);

  // Fetch matching catalog items from backend when open
  useEffect(() => {
    if (!open) return;
    updatePosition();

    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    let active = true;
    setLoading(true);
    setFetchError(false);

    productsApi
      .list({ search: debouncedQuery, page: 1, limit: 20 }, { signal: controller.signal })
      .then((res) => {
        if (!active) return;
        const payload = res?.data;
        const list = Array.isArray(payload?.products)
          ? payload.products
          : Array.isArray(payload)
          ? payload
          : [];
        setResults(list);
        setTotal(typeof payload?.total === 'number' ? payload.total : list.length);
        setActiveIndex(-1);
      })
      .catch((err) => {
        if (!active || err?.name === 'AbortError') return;
        setResults([]);
        setTotal(0);
        setFetchError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [open, debouncedQuery, updatePosition]);

  // Reposition on scroll / resize while open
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
        textareaElRef.current?.contains(e.target) ||
        menuRef.current?.contains(e.target)
      ) {
        return;
      }
      setOpen(false);
      setActiveIndex(-1);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open, textareaElRef]);

  // Keep highlighted item visible
  useEffect(() => {
    if (!open || activeIndex < 0 || !listRef.current) return;
    const activeEl = listRef.current.children[activeIndex];
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, open]);

  const handleSelect = (prod) => {
    onSelectProduct?.(prod);
    setOpen(false);
    setActiveIndex(-1);
  };

  const handleKeyDown = (e) => {
    if (!open) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        updatePosition();
        setOpen(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      setActiveIndex(-1);
    } else if (e.key === 'ArrowDown') {
      if (results.length > 0) {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % results.length);
      }
    } else if (e.key === 'ArrowUp') {
      if (results.length > 0) {
        e.preventDefault();
        setActiveIndex((prev) => (prev <= 0 ? results.length - 1 : prev - 1));
      }
    } else if (e.key === 'Enter' && activeIndex >= 0 && results[activeIndex]) {
      e.preventDefault();
      handleSelect(results[activeIndex]);
    } else if (e.key === 'Tab') {
      setOpen(false);
      setActiveIndex(-1);
    }
  };

  return (
    <div className="relative w-full">
      <textarea
        ref={textareaElRef}
        id={id}
        rows={rows}
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        placeholder={placeholder}
        value={value}
        onFocus={() => {
          updatePosition();
          setOpen(true);
        }}
        onChange={(e) => {
          onChange?.(e.target.value);
          if (autoResize) {
            const el = e.target;
            el.style.height = 'auto';
            el.style.height = `${el.scrollHeight}px`;
          }
          if (!open) {
            updatePosition();
            setOpen(true);
          }
          setActiveIndex(-1);
        }}
        onKeyDown={handleKeyDown}
        className={[
          'w-full rounded-lg border px-3 py-2 text-sm font-normal text-text bg-surface placeholder:text-faint',
          'focus:outline-none focus:ring-2 focus:ring-accent focus:border-accent leading-snug',
          autoResize ? 'resize-none overflow-hidden' : 'resize-y',
          error ? 'border-danger' : 'border-border',
        ].join(' ')}
        style={autoResize ? { minHeight: '40px' } : undefined}
      />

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
              zIndex: 60,
            }}
            className="rounded-lg border border-border bg-surface shadow-[var(--shadow-elevated)] overflow-hidden"
          >
            <div className="px-3 py-1.5 border-b border-border bg-bg flex items-center justify-between text-[11px] font-medium text-muted">
              <span className="inline-flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5 text-accent" />
                Saved Products & Services
              </span>
              {loading && <Loader2 className="w-3 h-3 animate-spin text-muted" />}
            </div>

            <ul
              ref={listRef}
              role="listbox"
              style={{ maxHeight: `${coords.maxHeight}px` }}
              className="overflow-y-auto divide-y divide-border text-sm"
            >
              {loading && results.length === 0 ? (
                <li className="px-3 py-4 text-xs text-muted flex items-center justify-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Searching saved catalog…</span>
                </li>
              ) : fetchError ? (
                <li className="px-3 py-3 text-xs text-muted text-center">
                  Could not load saved items. Continue typing to enter a custom description.
                </li>
              ) : results.length === 0 ? (
                <li className="px-3 py-3 text-xs text-muted text-center">
                  {searchQuery
                    ? `No saved items match "${searchQuery}". Keep typing to use a custom description.`
                    : 'No saved products or services yet. Type any custom description.'}
                </li>
              ) : (
                results.map((prod, idx) => {
                  const isActive = idx === activeIndex;
                  return (
                    <li
                      key={prod.id || prod._id || idx}
                      role="option"
                      aria-selected={isActive}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelect(prod);
                      }}
                      className={`px-3 py-2.5 cursor-pointer flex items-start justify-between gap-3 transition-colors ${
                        isActive ? 'bg-surface-hover' : 'hover:bg-surface-hover'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-text text-xs sm:text-sm truncate">
                          {prod.name}
                        </div>
                        {prod.description && (
                          <div className="text-[11px] text-muted truncate mt-0.5">
                            {prod.description}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted mt-1">
                          <span>Unit: {prod.unit || 'Nos'}</span>
                          <span>·</span>
                          <span>GST: {prod.gstRate ?? 18}%</span>
                          {prod.hsnSac && (
                            <>
                              <span>·</span>
                              <span>HSN/SAC: {prod.hsnSac}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs sm:text-sm font-semibold text-text tabular-nums">
                          {formatCurrency(prod.rate ?? 0)}
                        </div>
                        <span className="text-[11px] font-medium text-accent">
                          Select
                        </span>
                      </div>
                    </li>
                  );
                })
              )}
            </ul>

            {!loading && total > results.length && (
              <div className="px-3 py-1.5 border-t border-border bg-bg text-[11px] text-muted">
                Showing {results.length} of {total} matches — type more to narrow results
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}

export default ProductDescriptionCombobox;
