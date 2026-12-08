/**
 * InvoiceDetails.jsx — GST Tax Invoice View Page (/app/invoices/:id)
 *
 * Design System:
 *  - Colors: strictly semantic tokens (bg, surface, border, text, muted, faint, accent, danger)
 *  - Layout: max-w-screen-xl mx-auto w-full px-4 sm:px-6 py-6 font-sans, pb-24 lg:pb-12
 *  - Header: back link "Invoices" (preserves query string/filters), invoice number (or "Draft"),
 *    StatusBadge, primary action button, "Download PDF" secondary button (icon-only below sm with tooltip),
 *    and Radix DropdownMenu kebab.
 *  - Two columns from lg: main 1fr and side panel 320px (sticky top-6), gap-8.
 *  - Below lg: compact summary strip (customer, total, status) above document, document in
 *    overflow-x-auto, sticky bottom bar for primary action with safe-area padding.
 *  - Main: existing GST invoice document preview inside one surface container (no nested cards).
 *  - Quiet status banners above document (Cancelled, Draft).
 *  - Side panel: Summary, Payment, and Activity timeline separated by 1px dividers.
 *  - ConfirmDialog with specific button labels and inline error display for 409/422.
 *  - TanStack Query invalidation across detail, list, counts, summary, and customers/list.
 */

import { useState } from 'react';
import { useParams, useLocation, useNavigate, Link, Navigate, useSearchParams } from 'react-router-dom';
import { PATHS } from '@/app/routes/paths';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Download,
  Edit3,
  Copy,
  Trash2,
  CheckCircle2,
  XCircle,
  RefreshCw,
  AlertCircle,
  FileText
} from 'lucide-react';

import { useAuth } from '@/features/auth';
import { invoicesApi, invoiceQueryKeys } from '../api/invoices.api';
import { customerQueryKeys } from '../api/customers.api';
import { formatCurrency } from '../utils/currency';
import { formatDate } from '../utils/date';
import { formatDDMMYYYY, StatusBadge } from '../components/invoice/InvoicesTable';
import { getStateByName, getStateByCode } from '../gst/taxRules';
import { useAppNavigate } from '../utils/navigation';
import { PageHeader } from '../components/layout/PageHeader';
import { Button } from '../components/invoice/InvoiceEditorUI';
import { DropdownMenu } from '../components/ui/DropdownMenu';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { InvoiceDocument } from '../components/invoice/document/InvoiceDocument';

export function InvoiceDetails({ invoiceId: propInvoiceId, onNavigate: propOnNavigate }) {
  const params = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const appNavigate = useAppNavigate();
  const onNavigate = propOnNavigate || appNavigate;
  const invoiceId = propInvoiceId || params.id;
  const { isLoaded, isSignedIn } = useAuth();
  const queryClient = useQueryClient();

  // Allow view mode override via ?view=true (otherwise drafts redirect to editor)
  const allowDraftView = searchParams.get('view') === 'true';

  // Confirmation dialog state
  const [confirmState, setConfirmState] = useState({
    type: null, // 'issue' | 'mark-paid' | 'mark-unpaid' | 'cancel' | 'delete'
    loading: false,
    error: ''
  });

  // TanStack Query for invoice details
  const {
    data: invoiceRes,
    isLoading: loading,
    error: queryError,
    refetch
  } = useQuery({
    queryKey: invoiceQueryKeys.detail(invoiceId),
    queryFn: () => invoicesApi.get(invoiceId),
    enabled: Boolean(isLoaded && isSignedIn && invoiceId)
  });

  const invoice = invoiceRes?.data || null;

  // Handle back link (preserves query string/filters from invoices list)
  const handleBack = () => {
    const fromUrl = location.state?.from;
    if (fromUrl) {
      navigate(fromUrl);
    } else {
      onNavigate('invoices');
    }
  };

  // TanStack Query invalidation helper
  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: invoiceQueryKeys.detail(invoiceId) }),
      queryClient.invalidateQueries({ queryKey: invoiceQueryKeys.lists() }),
      queryClient.invalidateQueries({ queryKey: ['invoices', 'counts'] }),
      queryClient.invalidateQueries({ queryKey: ['invoices', 'summary'] }),
      queryClient.invalidateQueries({ queryKey: customerQueryKeys.all })
    ]);
  };

  // Duplicate mutation
  const duplicateMutation = useMutation({
    mutationFn: (id) => invoicesApi.duplicate(id),
    onSuccess: async (res) => {
      await invalidateAll();
      const newId = res?.data?.id || res?.data?._id;
      if (newId) onNavigate('edit-invoice', newId);
    },
    onError: (err) => {
      alert(err.message || 'Failed to duplicate invoice.');
    }
  });

  const handleDuplicate = () => {
    if (!invoice) return;
    const targetId = invoice._id || invoice.id;
    duplicateMutation.mutate(targetId);
  };

  // PDF download handler
  const handleDownloadPDF = async () => {
    if (!invoice) return;
    try {
      const { generateInvoicePDF } = await import('../pdf/generateInvoicePDF');
      generateInvoicePDF(invoice, { action: 'download' });
    } catch (err) {
      console.error('Failed to generate PDF:', err);
      alert('Failed to generate invoice PDF.');
    }
  };

  // Confirm dialog action handler with 409/422 error mapping
  const handleConfirmAction = async () => {
    const type = confirmState.type;
    if (!type || !invoice) return;
    const targetId = invoice._id || invoice.id;

    setConfirmState((prev) => ({ ...prev, loading: true, error: '' }));

    try {
      if (type === 'mark-paid') {
        await invoicesApi.markPaid(targetId);
      } else if (type === 'mark-unpaid') {
        await invoicesApi.markUnpaid(targetId);
      } else if (type === 'issue') {
        await invoicesApi.issue(targetId);
      } else if (type === 'cancel') {
        await invoicesApi.cancel(targetId);
      } else if (type === 'delete') {
        await invoicesApi.deleteDraft(targetId);
      }

      await invalidateAll();
      setConfirmState({ type: null, loading: false, error: '' });

      if (type === 'delete') {
        handleBack();
      }
    } catch (err) {
      let msg = err.message || 'Action failed. Please try again.';
      if (err.status === 409) {
        msg = err.message || 'Invoice has already been updated or has a conflicting status.';
      } else if (err.status === 422) {
        msg = err.message || 'Validation failed. Please verify that all invoice details are complete.';
      }
      setConfirmState((prev) => ({ ...prev, loading: false, error: msg }));
    }
  };

  // Redirect drafts to editor automatically unless ?view=true is specified
  if (invoice && invoice.status === 'Draft' && !allowDraftView) {
    return (
      <Navigate
        to={PATHS.APP.invoiceEdit(invoice._id || invoice.id)}
        replace
        state={location.state}
      />
    );
  }

  // Loading skeleton matching 2-column layout
  if (loading) {
    return (
      <div className="w-full bg-bg text-text font-sans">
        <div className="max-w-screen-xl mx-auto w-full px-4 sm:px-6 py-6 space-y-6 animate-pulse">
          <div className="space-y-2">
            <div className="h-4 bg-border rounded w-20" />
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="h-7 bg-border rounded w-48" />
                <div className="h-5 bg-border rounded w-16" />
              </div>
              <div className="flex items-center gap-2">
                <div className="h-9 bg-border rounded w-28" />
                <div className="h-9 bg-border rounded w-9" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-8 items-start">
            <div className="h-[650px] bg-surface rounded-xl border border-border" />
            <div className="h-[360px] bg-surface rounded-xl border border-border" />
          </div>
        </div>
      </div>
    );
  }

  // Not found (404/400)
  const isNotFound =
    !invoice ||
    queryError?.status === 404 ||
    queryError?.status === 400 ||
    queryError?.code === 'INVALID_ID' ||
    queryError?.code === 'INVOICE_NOT_FOUND';

  if (!loading && (isNotFound || (!invoice && queryError))) {
    return (
      <div className="w-full bg-bg text-text font-sans">
        <div className="max-w-screen-xl mx-auto w-full px-4 sm:px-6 py-12">
          <div className="max-w-md mx-auto text-center p-8 rounded-xl border border-border bg-surface space-y-4">
            <div className="w-12 h-12 rounded-xl bg-border/50 text-muted flex items-center justify-center mx-auto">
              <FileText className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-text">Invoice not found</h2>
              <p className="text-xs text-muted">
                This invoice does not exist or may have been removed.
              </p>
            </div>
            <Button
              variant="secondary"
              size="md"
              onClick={handleBack}
              className="inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Invoices
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // Other error with Retry
  if (!loading && queryError) {
    return (
      <div className="w-full bg-bg text-text font-sans">
        <div className="max-w-screen-xl mx-auto w-full px-4 sm:px-6 py-12">
          <div className="max-w-md mx-auto text-center p-8 rounded-xl border border-border bg-surface space-y-4">
            <div className="w-12 h-12 rounded-xl bg-danger/10 text-danger flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-text">Failed to load invoice</h2>
              <p className="text-xs text-muted">
                {queryError.message || 'Unable to load invoice details. Please check your connection.'}
              </p>
            </div>
            <div className="flex items-center justify-center gap-3">
              <Button variant="secondary" size="md" onClick={handleBack}>
                Back to Invoices
              </Button>
              <Button variant="primary" size="md" onClick={() => refetch()}>
                Retry
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Invoice variables
  const business = invoice.business || {};
  const customer = invoice.customer || {};
  const posState = invoice.placeOfSupply || customer.state || business.state || '';
  const posObj = getStateByName(posState) || getStateByCode(posState);
  const posName = posObj ? `${posObj.name} (${posObj.code})` : posState;
  const netTotal = Number(invoice.netTotal ?? invoice.grandTotal ?? 0);
  const customerId = invoice.customerId || customer.id || customer._id;
  const hasRealCustomerId = Boolean(customerId);
  const customerName = customer.name || 'Walk-in Customer';
  const invoiceTitle = invoice.invoiceNumber || 'Draft';

  // Build kebab menu items based on status
  const getKebabItems = () => {
    const isDraft = invoice.status === 'Draft';
    const isIssued = invoice.status === 'Issued';
    const isPaid = invoice.status === 'Paid';
    const isCancelled = invoice.status === 'Cancelled';

    const menu = [];

    if (isDraft) {
      menu.push({
        label: 'Duplicate',
        icon: Copy,
        onSelect: handleDuplicate
      });
      menu.push({
        label: 'Delete draft',
        icon: Trash2,
        danger: true,
        dividerBefore: true,
        onSelect: () => setConfirmState({ type: 'delete', loading: false, error: '' })
      });
    }

    if (isIssued) {
      menu.push({
        label: 'Duplicate',
        icon: Copy,
        onSelect: handleDuplicate
      });
      menu.push({
        label: 'Cancel invoice',
        icon: XCircle,
        danger: true,
        dividerBefore: true,
        onSelect: () => setConfirmState({ type: 'cancel', loading: false, error: '' })
      });
    }

    if (isPaid) {
      menu.push({
        label: 'Mark as unpaid',
        icon: RefreshCw,
        onSelect: () => setConfirmState({ type: 'mark-unpaid', loading: false, error: '' })
      });
      menu.push({
        label: 'Duplicate',
        icon: Copy,
        onSelect: handleDuplicate
      });
    }

    if (isCancelled) {
      menu.push({
        label: 'Duplicate',
        icon: Copy,
        onSelect: handleDuplicate
      });
    }

    return menu;
  };

  // Build activity timeline items from existing timestamps
  const activityEvents = [];
  if (invoice.createdAt) {
    activityEvents.push({
      label: 'Draft created',
      date: formatDate(invoice.createdAt),
      dotClass: 'bg-muted'
    });
  }
  if (invoice.issuedAt || (invoice.status !== 'Draft' && invoice.invoiceDate)) {
    activityEvents.push({
      label: 'Invoice issued',
      date: formatDate(invoice.issuedAt || invoice.invoiceDate),
      dotClass: 'bg-[var(--info)]'
    });
  }
  const paidTimestamp = invoice.paidAt || (invoice.status === 'Paid' ? invoice.updatedAt : null);
  if (paidTimestamp) {
    activityEvents.push({
      label: 'Marked as paid',
      date: formatDate(paidTimestamp),
      dotClass: 'bg-[var(--success)]'
    });
  }
  const cancelledTimestamp = invoice.cancelledAt || (invoice.status === 'Cancelled' ? invoice.updatedAt : null);
  if (cancelledTimestamp) {
    activityEvents.push({
      label: 'Invoice cancelled',
      date: formatDate(cancelledTimestamp),
      dotClass: 'bg-danger'
    });
  }

  // Primary Action Button (Header & Bottom Bar)
  const renderPrimaryAction = () => {
    if (invoice.status === 'Draft') {
      return (
        <Button
          variant="primary"
          size="sm"
          onClick={() => setConfirmState({ type: 'issue', loading: false, error: '' })}
          className="h-9 px-3 text-xs shrink-0"
        >
          <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
          <span>Issue</span>
        </Button>
      );
    }

    if (invoice.status === 'Issued') {
      return (
        <Button
          variant="primary"
          size="sm"
          onClick={() => setConfirmState({ type: 'mark-paid', loading: false, error: '' })}
          className="h-9 px-3 text-xs shrink-0"
        >
          <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
          <span>Mark as paid</span>
        </Button>
      );
    }

    return null;
  };

  const primaryActionButton = renderPrimaryAction();

  return (
    <div className="w-full bg-bg text-text font-sans flex flex-col min-h-full">
      <div className="max-w-screen-xl mx-auto w-full px-4 sm:px-6 py-6 space-y-6 pb-28 lg:pb-12 flex-1 flex flex-col">
        {/* ── 1. Page Header ──────────────────────────────────────────────── */}
        <div className="no-print">
          <PageHeader
          title={invoiceTitle}
          backLink={{
            label: 'Invoices',
            onClick: handleBack
          }}
          badge={<StatusBadge status={invoice.status} />}
          actions={
            <div className="flex items-center gap-2">
              {/* Draft only: secondary Edit button */}
              {invoice.status === 'Draft' && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onNavigate('edit-invoice', invoice._id || invoice.id)}
                  className="h-9 px-3 text-xs shrink-0"
                >
                  <Edit3 className="w-3.5 h-3.5 mr-1.5" />
                  <span>Edit</span>
                </Button>
              )}

              {/* Primary action (Draft: Issue, Issued: Mark as paid) */}
              <div className="hidden lg:flex items-center">
                {primaryActionButton}
              </div>

              {/* Download PDF secondary button (icon-only below sm with tooltip) */}
              <Button
                variant="secondary"
                size="sm"
                onClick={handleDownloadPDF}
                aria-label="Download PDF"
                title="Download PDF"
                className="h-9 px-2.5 sm:px-3 text-xs shrink-0"
              >
                <Download className="w-3.5 h-3.5 sm:mr-1.5" />
                <span className="hidden sm:inline">Download PDF</span>
              </Button>

              {/* Dropdown Kebab Menu */}
              <DropdownMenu
                ariaLabel={`Actions for invoice ${invoice.invoiceNumber || 'draft'}`}
                items={getKebabItems()}
              />
            </div>
          }
        />
        </div>

        {/* ── 2. Compact Summary Strip (< lg) ─────────────────────────────── */}
        <div className="no-print lg:hidden rounded-xl border border-border bg-surface p-3.5 flex items-center justify-between gap-3 text-xs">
          <div className="min-w-0 flex-1">
            <span className="text-[11px] text-muted block">Customer</span>
            {hasRealCustomerId ? (
              <Link
                to={PATHS.APP.customer(customerId)}
                className="font-medium text-text hover:text-accent hover:underline truncate block"
              >
                {customerName}
              </Link>
            ) : (
              <span className="font-medium text-text truncate block">{customerName}</span>
            )}
          </div>
          <div className="text-right shrink-0 px-2">
            <span className="text-[11px] text-muted block">Total</span>
            <span className="font-semibold text-text tabular-nums">{formatCurrency(netTotal)}</span>
          </div>
          <div className="shrink-0">
            <StatusBadge status={invoice.status} />
          </div>
        </div>

        {/* ── 3. Quiet Status Banners ─────────────────────────────────────── */}
        {invoice.status === 'Cancelled' && (
          <div className="no-print rounded-lg border border-[#FECDCA] bg-[var(--danger-bg)] px-4 py-2.5 text-xs text-danger flex items-center gap-2">
            <XCircle className="w-4 h-4 shrink-0 text-danger" />
            <span>
              Cancelled on {formatDate(invoice.cancelledAt || invoice.updatedAt)}
            </span>
          </div>
        )}

        {invoice.status === 'Draft' && (
          <div className="no-print rounded-lg border border-border bg-surface px-4 py-2.5 text-xs text-muted flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-muted" />
            <span>Draft. Not yet issued.</span>
          </div>
        )}

        {/* ── 4. Main Two-Column Layout ───────────────────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-8 items-start">
          {/* ══ MAIN COLUMN: White Document Sheet on page background ════════ */}
          <main className="min-w-0">
            <div className="rounded-xl border border-border bg-white p-4 sm:p-8 overflow-x-auto shadow-[var(--shadow-card)] print-page">
              <div className="min-w-[680px] sm:min-w-0">
                <InvoiceDocument invoice={invoice} />
              </div>
            </div>
          </main>

          {/* ══ SIDE PANEL: Summary, Payment, Activity (1px dividers, no cards) ══ */}
          <aside className="no-print w-full lg:w-[320px] shrink-0 sticky top-6 self-start rounded-xl border border-border bg-surface divide-y divide-border text-xs">
            {/* Section 1: Summary */}
            <div className="p-4 space-y-3">
              <h3 className="text-xs font-semibold text-text uppercase tracking-wider">Summary</h3>
              <div className="space-y-2">
                <div className="flex justify-between items-baseline gap-2">
                  <span className="text-muted">Customer</span>
                  {hasRealCustomerId ? (
                    <Link
                      to={PATHS.APP.customer(customerId)}
                      className="font-medium text-text hover:text-accent hover:underline text-right truncate max-w-[180px]"
                    >
                      {customerName}
                    </Link>
                  ) : (
                    <span className="text-muted text-right truncate max-w-[180px]">
                      {customerName}
                    </span>
                  )}
                </div>
                <div className="flex justify-between items-baseline gap-2">
                  <span className="text-muted">Invoice Date</span>
                  <span className="font-medium text-text tabular-nums">{formatDDMMYYYY(invoice.invoiceDate)}</span>
                </div>
                <div className="flex justify-between items-baseline gap-2">
                  <span className="text-muted">Due Date</span>
                  <span className="font-medium text-text tabular-nums">
                    {invoice.dueDate ? formatDDMMYYYY(invoice.dueDate) : 'Immediate'}
                  </span>
                </div>
                <div className="flex justify-between items-baseline gap-2">
                  <span className="text-muted">Place of Supply</span>
                  <span className="font-medium text-text text-right truncate max-w-[180px]" title={posName}>
                    {posName || '—'}
                  </span>
                </div>
              </div>
            </div>

            {/* Section 2: Payment */}
            <div className="p-4 space-y-3">
              <h3 className="text-xs font-semibold text-text uppercase tracking-wider">Payment</h3>
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-muted">Status</span>
                  <StatusBadge status={invoice.status} />
                </div>
                <div className="flex justify-between items-baseline">
                  <span className="text-muted">Total</span>
                  <span className="font-semibold text-text tabular-nums">{formatCurrency(netTotal)}</span>
                </div>
                <div className="flex justify-between items-baseline">
                  <span className="text-muted">Paid amount</span>
                  <span
                    className={`tabular-nums ${
                      (invoice.status === 'Paid' ? netTotal : 0) > 0
                        ? 'font-medium text-[var(--success)]'
                        : 'font-medium text-text'
                    }`}
                  >
                    {formatCurrency(invoice.status === 'Paid' ? netTotal : 0)}
                  </span>
                </div>
                <div className="flex justify-between items-baseline pt-1.5 border-t border-border">
                  <span className="font-medium text-text">Balance due</span>
                  <span
                    className={`font-semibold tabular-nums ${
                      invoice.status === 'Paid' || invoice.status === 'Cancelled'
                        ? 'text-muted'
                        : 'text-[var(--warning)]'
                    }`}
                  >
                    {formatCurrency(invoice.status === 'Paid' || invoice.status === 'Cancelled' ? 0 : netTotal)}
                  </span>
                </div>
              </div>
            </div>

            {/* Section 3: Activity Timeline */}
            {activityEvents.length > 0 && (
              <div className="p-4 space-y-3">
                <h3 className="text-xs font-semibold text-text uppercase tracking-wider">Activity</h3>
                <div className="relative pl-4 space-y-3 before:absolute before:left-1.5 before:top-1.5 before:bottom-1.5 before:w-px before:bg-border">
                  {activityEvents.map((evt, idx) => (
                    <div key={idx} className="relative space-y-0.5">
                      <span className={`absolute -left-4 top-1 w-2 h-2 rounded-full ${evt.dotClass}`} />
                      <p className="font-medium text-text text-xs leading-none">{evt.label}</p>
                      <p className="text-[11px] text-muted leading-none">{evt.date}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>

        {/* ── 5. Sticky Bottom Bar for Primary Action (< lg) ──────────────── */}
        {primaryActionButton && (
          <div className="no-print lg:hidden fixed bottom-0 left-0 right-0 p-3 bg-surface/90 backdrop-blur-md border-t border-border z-20 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center justify-end gap-3 shadow-lg">
            {invoice.status === 'Draft' && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onNavigate('edit-invoice', invoice._id || invoice.id)}
                className="h-9 px-3 text-xs"
              >
                <Edit3 className="w-3.5 h-3.5 mr-1" />
                <span>Edit</span>
              </Button>
            )}
            {primaryActionButton}
          </div>
        )}
      </div>

      {/* ── Confirmation Dialogs ────────────────────────────────────────── */}
      <ConfirmDialog
        isOpen={confirmState.type === 'issue'}
        title="Issue invoice?"
        description="It will get the next invoice number and can't be edited afterwards."
        confirmLabel="Issue invoice"
        cancelLabel="Cancel"
        loading={confirmState.loading}
        error={confirmState.error}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmState({ type: null, loading: false, error: '' })}
      />

      <ConfirmDialog
        isOpen={confirmState.type === 'mark-paid'}
        title={`Mark invoice ${invoice.invoiceNumber || ''} as paid?`}
        description="This will record the invoice as fully paid."
        confirmLabel="Mark as paid"
        cancelLabel="Cancel"
        loading={confirmState.loading}
        error={confirmState.error}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmState({ type: null, loading: false, error: '' })}
      />

      <ConfirmDialog
        isOpen={confirmState.type === 'mark-unpaid'}
        title={`Mark invoice ${invoice.invoiceNumber || ''} as unpaid?`}
        description="This will revert the status back to Issued."
        confirmLabel="Mark as unpaid"
        cancelLabel="Cancel"
        loading={confirmState.loading}
        error={confirmState.error}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmState({ type: null, loading: false, error: '' })}
      />

      <ConfirmDialog
        isOpen={confirmState.type === 'cancel'}
        title={`Cancel invoice ${invoice.invoiceNumber || ''}?`}
        description="It stays on record but is marked cancelled. This can't be undone."
        confirmLabel="Cancel invoice"
        cancelLabel="Cancel"
        destructive
        loading={confirmState.loading}
        error={confirmState.error}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmState({ type: null, loading: false, error: '' })}
      />

      <ConfirmDialog
        isOpen={confirmState.type === 'delete'}
        title="Delete draft invoice?"
        description="This draft invoice will be permanently removed. This action cannot be undone."
        confirmLabel="Delete draft"
        cancelLabel="Cancel"
        destructive
        loading={confirmState.loading}
        error={confirmState.error}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmState({ type: null, loading: false, error: '' })}
      />
    </div>
  );
}

export default InvoiceDetails;
