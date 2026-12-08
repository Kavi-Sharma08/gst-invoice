import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, AlertCircle, Loader2 } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { PATHS } from '@/app/routes/paths';

// TODO: temporary dependency, unify Button in components/ui (see CHANGELOG follow-ups)
import { Button } from '@/components/invoice/InvoiceEditorUI';

import { CHART_TABS, getPeriodOptions } from './constants';
import { useDashboardData } from './hooks/useDashboardData';
import { DashboardSkeleton } from './components/DashboardSkeleton';
import { PeriodFilter } from './components/PeriodFilter';
import { KpiGrid } from './components/KpiGrid';
import { RevenueChartCard } from './components/RevenueChartCard';
import { RecentInvoicesCard } from './components/RecentInvoicesCard';
import { GstLiabilityCard } from './components/GstLiabilityCard';

/**
 * DashboardPage — composition root for the Dashboard feature module.
 * All financial aggregates and chart series are computed on the backend via /invoices/dashboard.
 */
export function DashboardPage() {
  const navigate = useNavigate();
  const [chartTab, setChartTab] = useState(CHART_TABS.REVENUE_TAX);
  const [period, setPeriod] = useState('Last 6 months');
  const periodOptions = useMemo(() => getPeriodOptions(), []);

  // Fetch authoritative backend aggregates for the selected period
  const { dashboard, loading, isFetching, error, reload } = useDashboardData(period);

  const kpis = dashboard?.kpis || {
    taxableTurnover: 0,
    gstTotal: 0,
    cgstTotal: 0,
    sgstTotal: 0,
    igstTotal: 0,
    dueAmount: 0,
    issuedUnpaidCount: 0,
    customersCount: 0,
    invoicesCount: 0,
    hasIssuedInvoices: false,
    allTaxZero: true,
    trend: null,
  };

  const chart = dashboard?.chart || {
    monthLabels: [],
    taxableData: [],
    totalTaxData: [],
    cgstSgstData: [],
    igstData: [],
  };

  const recentInvoices = dashboard?.recentInvoices || [];

  const isGstBreakdown = chartTab === CHART_TABS.GST_BREAKDOWN;
  const seriesNames = useMemo(
    () =>
      isGstBreakdown
        ? { primary: 'CGST + SGST', secondary: 'IGST' }
        : { primary: 'Taxable sales', secondary: 'GST collected' },
    [isGstBreakdown]
  );

  const primaryData = isGstBreakdown ? chart.cgstSgstData : chart.taxableData;
  const secondaryData = isGstBreakdown ? chart.igstData : chart.totalTaxData;
  const isChartEmpty =
    primaryData.length === 0 ||
    (primaryData.every((v) => v === 0) && secondaryData.every((v) => v === 0));

  // Initial load skeleton (all hooks already invoked above)
  if (loading && !dashboard) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="w-full bg-bg text-text font-sans flex flex-col min-h-full">
      <div className="mx-auto max-w-screen-xl w-full px-4 sm:px-6 py-6 space-y-4 pb-24 lg:pb-12">
        {/* Semantic h1 + Document title via PageHeader */}
        <PageHeader title="Dashboard" srOnlyTitle />

        {/* ── Row 1: Period Filter on Left + New Invoice on Right ────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <PeriodFilter
              options={periodOptions}
              value={period}
              onChange={setPeriod}
            />
            {isFetching && (
              <span className="inline-flex items-center gap-1.5 text-xs text-muted">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Updating…</span>
              </span>
            )}
          </div>

          <Button
            variant="primary"
            size="md"
            onClick={() => navigate(PATHS.APP.INVOICE_NEW)}
            className="h-10 px-4 rounded-lg shrink-0 sm:ml-auto"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            <span>New invoice</span>
          </Button>
        </div>

        {/* Error Notice */}
        {error && (
          <div className="flex items-center justify-between rounded-lg border border-[#FECDCA] bg-[var(--danger-bg)] px-4 py-2.5 text-sm gap-3">
            <div className="flex items-center gap-2 text-danger min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="truncate">{error}</span>
            </div>
            <Button variant="secondary" size="sm" onClick={reload} className="shrink-0">
              Retry
            </Button>
          </div>
        )}

        {/* ── 4 KPI Stat Cards (1 row from md, 2x2 below) ────────────────────── */}
        <KpiGrid
          taxableTurnover={kpis.taxableTurnover}
          gstTotal={kpis.gstTotal}
          cgstTotal={kpis.cgstTotal}
          sgstTotal={kpis.sgstTotal}
          igstTotal={kpis.igstTotal}
          dueAmount={kpis.dueAmount}
          issuedUnpaidCount={kpis.issuedUnpaidCount}
          customersCount={kpis.customersCount}
          invoicesCount={kpis.invoicesCount}
          trend={kpis.trend}
        />

        {/* ── Row 2: Revenue Chart (full width, Needs Attention removed) ─────── */}
        <RevenueChartCard
          chartTab={chartTab}
          onTabChange={setChartTab}
          isChartEmpty={isChartEmpty}
          monthLabels={chart.monthLabels}
          primaryData={primaryData}
          secondaryData={secondaryData}
          seriesNames={seriesNames}
        />

        {/* ── Row 3: Recent Invoices + GST Liability (Unified grid & right edge) ─ */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-4 items-start">
          <RecentInvoicesCard
            invoices={recentInvoices}
            onViewAll={() => navigate(PATHS.APP.INVOICES)}
            onNewInvoice={() => navigate(PATHS.APP.INVOICE_NEW)}
            onInvoiceClick={(id) => navigate(PATHS.APP.invoice(id))}
          />

          <GstLiabilityCard
            period={dashboard?.periodLabel || period}
            hasIssuedInvoices={kpis.hasIssuedInvoices}
            taxableTurnover={kpis.taxableTurnover}
            cgstTotal={kpis.cgstTotal}
            sgstTotal={kpis.sgstTotal}
            igstTotal={kpis.igstTotal}
            gstTotal={kpis.gstTotal}
            allTaxZero={kpis.allTaxZero}
          />
        </div>
      </div>
    </div>
  );
}

export default DashboardPage;
