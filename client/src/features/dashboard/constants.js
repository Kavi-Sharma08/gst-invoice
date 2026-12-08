import { getFinancialYearLabel } from './utils/dateRanges';

export const CHART_TABS = {
  REVENUE_TAX: 'rt',
  GST_BREAKDOWN: 'gb',
};

export const RECENT_INVOICES_LIMIT = 5;

/**
 * Returns dynamic period options with current Indian FY label.
 */
export function getPeriodOptions(now = new Date()) {
  return ['This month', 'Last 6 months', getFinancialYearLabel(now), 'All time'];
}

/**
 * Maps a UI period tab label to the backend /invoices/dashboard `range` query value.
 */
export function periodToRangeParam(period) {
  if (period === 'This month') return 'this-month';
  if (period === 'Last 6 months') return 'last-6-months';
  if (period === 'All time') return 'all-time';
  if (typeof period === 'string' && period.startsWith('FY ')) return 'current-fy';
  return 'last-6-months';
}
