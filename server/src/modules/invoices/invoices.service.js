import { Invoice } from './invoices.model.js';
import { Customer } from '../customers/customers.model.js';
import { BusinessProfile } from '../business/business.model.js';
import { getOwnedCustomer } from '../customers/customers.service.js';
import { determineTaxType, calculateInvoiceTotal, getStateByCode } from './invoice-calculation.service.js';
import { allocateNextInvoiceNumber } from './invoice-number.service.js';
import { AppError } from '../../shared/errors/app-error.js';
import { escapeRegex } from '../../shared/utils/regex.js';

// Re-export so existing tests that import escapeRegex from invoices.service continue to work
export { escapeRegex };


const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

function normalizeStatus(status) {
  if (!status || typeof status !== 'string') return null;
  const lower = status.trim().toLowerCase();
  if (lower === 'all') return null;
  if (lower === 'draft') return 'Draft';
  if (lower === 'issued') return 'Issued';
  if (lower === 'paid') return 'Paid';
  if (lower === 'cancelled') return 'Cancelled';
  return status;
}

/**
 * List lightweight invoice rows only.
 */
export async function listInvoices(
  userId,
  { page = 1, limit = 10, status = '', q = '', search = '', customerId = '', sort = '-invoiceDate', expand = false } = {}
) {
  const query = { userId };

  // Status filter (case-insensitive)
  const normStatus = normalizeStatus(status);
  if (normStatus) {
    query.status = normStatus;
  }

  // Text search on invoiceNumber and customer.name
  const searchQuery = (q || search || '').trim();
  if (searchQuery) {
    const safeRegex = new RegExp(escapeRegex(searchQuery), 'i');
    query.$or = [{ invoiceNumber: safeRegex }, { 'customer.name': safeRegex }];
  }

  // Customer ID filter
  if (customerId && customerId.trim()) {
    const cId = customerId.trim();
    query.$or = query.$or
      ? query.$or.map((cond) => ({ ...cond, $and: [{ $or: [{ customerId: cId }, { 'customer.id': cId }] }] }))
      : [{ customerId: cId }, { 'customer.id': cId }];
  }

  const pageNum = Math.max(1, Number(page) || 1);
  const isExpanded = expand === true || expand === 'true' || expand === 'legacy';
  const limitNum = isExpanded ? Math.min(500, Math.max(1, Number(limit) || 10)) : Math.min(100, Math.max(1, Number(limit) || 10));
  const skip = (pageNum - 1) * limitNum;

  // Projection: lightweight fields by default; full fields when expand=true
  const projection = isExpanded
    ? null
    : {
        _id: 1,
        userId: 1,
        invoiceNumber: 1,
        status: 1,
        customerId: 1,
        'customer.id': 1,
        'customer.name': 1,
        invoiceDate: 1,
        dueDate: 1,
        taxableAmount: 1,
        cgst: 1,
        sgst: 1,
        igst: 1,
        totalTax: 1,
        grandTotal: 1,
        roundOff: 1,
        netTotal: 1,
        currency: 1,
        createdAt: 1
      };

  const sortOrder = sort === 'oldest' || sort === 'invoiceDate' ? { invoiceDate: 1, createdAt: 1 } : { invoiceDate: -1, createdAt: -1 };

  const [invoices, total] = await Promise.all([
    Invoice.find(query, projection).sort(sortOrder).skip(skip).limit(limitNum),
    Invoice.countDocuments(query)
  ]);

  const rows = invoices.map((inv) => {
    const json = inv.toJSON();
    if (!isExpanded) {
      json.customer = {
        id: json.customer?.id || json.customerId || '',
        name: json.customer?.name || ''
      };
    }
    return json;
  });

  return {
    invoices: rows,
    total,
    page: pageNum,
    limit: limitNum
  };
}

/**
 * Get tab counts: { all, paid, issued, draft, cancelled }
 * Respects q and customerId, but NOT status.
 */
export async function getInvoiceCounts(userId, { q = '', search = '', customerId = '' } = {}) {
  const query = { userId };

  const searchQuery = (q || search || '').trim();
  if (searchQuery) {
    const safeRegex = new RegExp(escapeRegex(searchQuery), 'i');
    query.$or = [{ invoiceNumber: safeRegex }, { 'customer.name': safeRegex }];
  }

  if (customerId && customerId.trim()) {
    const cId = customerId.trim();
    query.$or = query.$or
      ? query.$or.map((cond) => ({ ...cond, $and: [{ $or: [{ customerId: cId }, { 'customer.id': cId }] }] }))
      : [{ customerId: cId }, { 'customer.id': cId }];
  }

  const [all, paid, issued, draft, cancelled] = await Promise.all([
    Invoice.countDocuments(query),
    Invoice.countDocuments({ ...query, status: 'Paid' }),
    Invoice.countDocuments({ ...query, status: 'Issued' }),
    Invoice.countDocuments({ ...query, status: 'Draft' }),
    Invoice.countDocuments({ ...query, status: 'Cancelled' })
  ]);

  return { all, paid, issued, draft, cancelled };
}

/**
 * Summary totals for stat cards and customer detail strip.
 * { totalBilled, paid, outstanding, invoiceCount }
 */
export async function getInvoiceSummary(userId, { customerId = '' } = {}) {
  const query = { userId };

  if (customerId && customerId.trim()) {
    const cId = customerId.trim();
    query.$or = [{ customerId: cId }, { 'customer.id': cId }];
  }

  const invoices = await Invoice.find(query, {
    status: 1,
    netTotal: 1,
    grandTotal: 1
  });

  let totalBilled = 0;
  let paid = 0;
  let outstanding = 0;
  let invoiceCount = 0;

  for (const inv of invoices) {
    const amount = Number(inv.netTotal ?? inv.grandTotal) || 0;
    if (inv.status !== 'Cancelled') {
      totalBilled += amount;
      invoiceCount++;
    }
    if (inv.status === 'Paid') {
      paid += amount;
    } else if (inv.status === 'Issued') {
      outstanding += amount;
    }
  }

  return {
    totalBilled: Math.round(totalBilled * 100) / 100,
    paid: Math.round(paid * 100) / 100,
    outstanding: Math.round(outstanding * 100) / 100,
    invoiceCount
  };
}

function toIsoDate(year, monthIndexZeroBased, day) {
  return `${year}-${String(monthIndexZeroBased + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getMonthShortLabel(year, monthIndexZeroBased) {
  return new Date(Date.UTC(year, monthIndexZeroBased, 1)).toLocaleDateString('en-IN', {
    month: 'short',
    timeZone: 'UTC'
  });
}

function getRangeConfig(range, now = new Date()) {
  // Use IST (Asia/Kolkata) calendar date for Indian GST business boundaries
  const istParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(now);
  const year = Number(istParts.find((p) => p.type === 'year').value);
  const month = Number(istParts.find((p) => p.type === 'month').value) - 1; // 0-based

  const fyStartYear = month >= 3 ? year : year - 1;
  const fyEndYear = fyStartYear + 1;
  const fyLabel = `FY ${fyStartYear}-${String(fyEndYear).slice(-2)}`;

  if (range === 'this-month') {
    const lastDay = new Date(year, month + 1, 0).getDate();
    const prevMonthDate = new Date(year, month - 1, 1);
    const prevLastDay = new Date(prevMonthDate.getFullYear(), prevMonthDate.getMonth() + 1, 0).getDate();

    return {
      range,
      periodLabel: 'This month',
      startDate: toIsoDate(year, month, 1),
      endDate: toIsoDate(year, month, lastDay),
      prevStartDate: toIsoDate(prevMonthDate.getFullYear(), prevMonthDate.getMonth(), 1),
      prevEndDate: toIsoDate(prevMonthDate.getFullYear(), prevMonthDate.getMonth(), prevLastDay),
      trendLabel: 'vs last month',
      months: [{ ym: `${year}-${String(month + 1).padStart(2, '0')}`, label: getMonthShortLabel(year, month) }]
    };
  }

  if (range === 'current-fy') {
    const months = [];
    for (let i = 0; i < 12; i++) {
      const d = new Date(fyStartYear, 3 + i, 1);
      months.push({
        ym: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        label: getMonthShortLabel(d.getFullYear(), d.getMonth())
      });
    }
    return {
      range,
      periodLabel: fyLabel,
      startDate: toIsoDate(fyStartYear, 3, 1),
      endDate: toIsoDate(fyEndYear, 2, 31),
      prevStartDate: null,
      prevEndDate: null,
      trendLabel: null,
      months
    };
  }

  if (range === 'all-time') {
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(year, month - i, 1);
      months.push({
        ym: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        label: getMonthShortLabel(d.getFullYear(), d.getMonth())
      });
    }
    return {
      range,
      periodLabel: 'All time',
      startDate: null,
      endDate: null,
      prevStartDate: null,
      prevEndDate: null,
      trendLabel: null,
      months
    };
  }

  // Default: 'last-6-months'
  const startD = new Date(year, month - 5, 1);
  const lastDay = new Date(year, month + 1, 0).getDate();
  const prevStartD = new Date(year, month - 11, 1);
  const prevEndD = new Date(year, month - 5, 0);

  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(year, month - i, 1);
    months.push({
      ym: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
      label: getMonthShortLabel(d.getFullYear(), d.getMonth())
    });
  }

  return {
    range: 'last-6-months',
    periodLabel: 'Last 6 months',
    startDate: toIsoDate(startD.getFullYear(), startD.getMonth(), 1),
    endDate: toIsoDate(year, month, lastDay),
    prevStartDate: toIsoDate(prevStartD.getFullYear(), prevStartD.getMonth(), 1),
    prevEndDate: toIsoDate(prevEndD.getFullYear(), prevEndD.getMonth(), prevEndD.getDate()),
    trendLabel: 'vs previous 6 months',
    months
  };
}

/**
 * Authoritative MongoDB aggregation for the Dashboard across all 4 date ranges.
 */
export async function getDashboardData(userId, { range = 'last-6-months' } = {}, now = new Date()) {
  const cfg = getRangeConfig(range, now);

  const dateBoundsMatch =
    cfg.startDate && cfg.endDate
      ? { effectiveDate: { $gte: cfg.startDate, $lte: cfg.endDate } }
      : {};

  const prevBoundsMatch =
    cfg.prevStartDate && cfg.prevEndDate
      ? { effectiveDate: { $gte: cfg.prevStartDate, $lte: cfg.prevEndDate } }
      : null;

  const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

  const [aggResult, customersCount] = await Promise.all([
    Invoice.aggregate([
      { $match: { userId } },
      {
        $addFields: {
          effectiveDate: {
            $cond: [
              { $and: [{ $ne: ['$invoiceDate', null] }, { $ne: ['$invoiceDate', ''] }] },
              { $substrBytes: ['$invoiceDate', 0, 10] },
              { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } }
            ]
          },
          effectiveTax: {
            $cond: [
              { $gt: [{ $ifNull: ['$totalTax', 0] }, 0] },
              '$totalTax',
              {
                $add: [
                  { $ifNull: ['$cgst', 0] },
                  { $ifNull: ['$sgst', 0] },
                  { $ifNull: ['$igst', 0] }
                ]
              }
            ]
          },
          effectiveNet: { $ifNull: ['$netTotal', { $ifNull: ['$grandTotal', 0] }] }
        }
      },
      {
        $addFields: {
          effectiveYm: { $substrBytes: ['$effectiveDate', 0, 7] }
        }
      },
      {
        $facet: {
          periodKpis: [
            { $match: dateBoundsMatch },
            {
              $group: {
                _id: null,
                taxableTurnover: {
                  $sum: {
                    $cond: [{ $ne: ['$status', 'Cancelled'] }, { $ifNull: ['$taxableAmount', 0] }, 0]
                  }
                },
                cgstTotal: {
                  $sum: {
                    $cond: [{ $ne: ['$status', 'Cancelled'] }, { $ifNull: ['$cgst', 0] }, 0]
                  }
                },
                sgstTotal: {
                  $sum: {
                    $cond: [{ $ne: ['$status', 'Cancelled'] }, { $ifNull: ['$sgst', 0] }, 0]
                  }
                },
                igstTotal: {
                  $sum: {
                    $cond: [{ $ne: ['$status', 'Cancelled'] }, { $ifNull: ['$igst', 0] }, 0]
                  }
                },
                gstTotal: {
                  $sum: {
                    $cond: [{ $ne: ['$status', 'Cancelled'] }, '$effectiveTax', 0]
                  }
                },
                dueAmount: {
                  $sum: {
                    $cond: [{ $eq: ['$status', 'Issued'] }, '$effectiveNet', 0]
                  }
                },
                issuedUnpaidCount: {
                  $sum: {
                    $cond: [{ $eq: ['$status', 'Issued'] }, 1, 0]
                  }
                },
                invoicesCount: {
                  $sum: {
                    $cond: [{ $ne: ['$status', 'Cancelled'] }, 1, 0]
                  }
                }
              }
            }
          ],
          ...(prevBoundsMatch
            ? {
                prevPeriodKpis: [
                  { $match: { ...prevBoundsMatch, status: { $ne: 'Cancelled' } } },
                  {
                    $group: {
                      _id: null,
                      taxableTurnover: { $sum: { $ifNull: ['$taxableAmount', 0] } }
                    }
                  }
                ]
              }
            : {}),
          monthlyChart: [
            { $match: { ...dateBoundsMatch, status: { $ne: 'Cancelled' } } },
            {
              $group: {
                _id: '$effectiveYm',
                taxable: { $sum: { $ifNull: ['$taxableAmount', 0] } },
                cgst: { $sum: { $ifNull: ['$cgst', 0] } },
                sgst: { $sum: { $ifNull: ['$sgst', 0] } },
                igst: { $sum: { $ifNull: ['$igst', 0] } },
                totalTax: { $sum: '$effectiveTax' }
              }
            },
            { $sort: { _id: 1 } }
          ],
          recentInvoices: [
            { $match: dateBoundsMatch },
            { $sort: { effectiveDate: -1, createdAt: -1 } },
            { $limit: 5 },
            {
              $project: {
                _id: 0,
                id: { $toString: '$_id' },
                invoiceNumber: 1,
                status: 1,
                invoiceDate: '$effectiveDate',
                dueDate: 1,
                customer: {
                  id: { $ifNull: ['$customer.id', ''] },
                  name: { $ifNull: ['$customer.name', 'Customer'] }
                },
                netTotal: '$effectiveNet',
                grandTotal: '$effectiveNet'
              }
            }
          ]
        }
      }
    ]),
    Customer.countDocuments({ userId, isArchived: { $ne: true } })
  ]);

  const facet = aggResult[0] || {};
  const kpiRaw = facet.periodKpis?.[0] || {};
  const prevRaw = facet.prevPeriodKpis?.[0] || {};

  const taxableTurnover = round2(kpiRaw.taxableTurnover);
  const cgstTotal = round2(kpiRaw.cgstTotal);
  const sgstTotal = round2(kpiRaw.sgstTotal);
  const igstTotal = round2(kpiRaw.igstTotal);
  const gstTotal = round2(kpiRaw.gstTotal);
  const dueAmount = round2(kpiRaw.dueAmount);
  const issuedUnpaidCount = Number(kpiRaw.issuedUnpaidCount || 0);
  const invoicesCount = Number(kpiRaw.invoicesCount || 0);

  let trend = null;
  const prevRev = round2(prevRaw.taxableTurnover);
  if (cfg.trendLabel && taxableTurnover > 0 && prevRev > 0) {
    const diffPct = ((taxableTurnover - prevRev) / prevRev) * 100;
    trend = {
      pct: Math.abs(diffPct).toFixed(1),
      isPositive: diffPct >= 0,
      label: cfg.trendLabel
    };
  }

  // Map monthly buckets
  const chartMap = new Map((facet.monthlyChart || []).map((m) => [m._id, m]));
  let buckets = cfg.months;

  // For 'all-time', if there are months outside the default 6-month window, use all distinct months up to 12
  if (cfg.range === 'all-time' && (facet.monthlyChart || []).length > 0) {
    const rawMonths = facet.monthlyChart.slice(-12);
    buckets = rawMonths.map((m) => {
      const [yStr, mStr] = String(m._id).split('-');
      const yNum = Number(yStr);
      const mNum = Number(mStr) - 1;
      return {
        ym: m._id,
        label: !isNaN(yNum) && !isNaN(mNum) ? getMonthShortLabel(yNum, mNum) : m._id
      };
    });
  }

  const monthLabels = buckets.map((b) => b.label);
  const taxableData = buckets.map((b) => round2(chartMap.get(b.ym)?.taxable));
  const totalTaxData = buckets.map((b) => round2(chartMap.get(b.ym)?.totalTax));
  const cgstSgstData = buckets.map((b) =>
    round2((chartMap.get(b.ym)?.cgst || 0) + (chartMap.get(b.ym)?.sgst || 0))
  );
  const igstData = buckets.map((b) => round2(chartMap.get(b.ym)?.igst));

  return {
    range: cfg.range,
    periodLabel: cfg.periodLabel,
    dateBounds: {
      start: cfg.startDate,
      end: cfg.endDate
    },
    kpis: {
      taxableTurnover,
      gstTotal,
      cgstTotal,
      sgstTotal,
      igstTotal,
      dueAmount,
      issuedUnpaidCount,
      customersCount,
      invoicesCount,
      hasIssuedInvoices: issuedUnpaidCount > 0 || invoicesCount > 0,
      allTaxZero: cgstTotal === 0 && sgstTotal === 0 && igstTotal === 0,
      trend
    },
    chart: {
      monthLabels,
      taxableData,
      totalTaxData,
      cgstSgstData,
      igstData
    },
    recentInvoices: facet.recentInvoices || []
  };
}

export async function getInvoiceById(userId, invoiceId) {
  const invoice = await Invoice.findOne({ _id: invoiceId, userId });
  if (!invoice) {
    throw new AppError('Invoice not found', 404, 'INVOICE_NOT_FOUND');
  }
  return invoice.toJSON();
}

/**
 * Creates a DRAFT invoice. Does NOT consume an invoice number.
 */
export async function createDraftInvoice(userId, data) {
  const business = await BusinessProfile.findOne({ userId });
  const sellerState = business?.state || '';

  // Security: verify customerId belongs to this user — prevents cross-tenant snapshot copying
  if (data.customerId) {
    const ownedCustomer = await getOwnedCustomer(userId, String(data.customerId));
    if (!ownedCustomer) {
      throw new AppError('Customer not found or access denied.', 404, 'CUSTOMER_NOT_FOUND');
    }
    if (ownedCustomer.isArchived) {
      throw new AppError('Cannot create an invoice for an archived customer.', 422, 'CUSTOMER_ARCHIVED');
    }
  }

  const customerState = data.placeOfSupply || data.customer?.state || sellerState;
  const taxType = determineTaxType(sellerState, customerState);

  const items = data.items || [];
  const calculation = calculateInvoiceTotal(items, taxType);

  const invoiceDoc = {
    userId,
    businessProfileId: business?._id,
    customerId: data.customerId || null,
    invoiceNumber: '', // Drafts do not have an invoice number
    invoiceDate: data.invoiceDate || new Date().toISOString().slice(0, 10),
    dueDate: data.dueDate || '',
    status: 'Draft',
    currency: data.currency || 'INR',
    placeOfSupply: customerState,
    taxType,
    reverseCharge: data.reverseCharge === 'Y' ? 'Y' : 'N',
    shipTo: {
      name: data.shipTo?.name || '',
      address: data.shipTo?.address || '',
      gstin: data.shipTo?.gstin || '',
      state: data.shipTo?.state || ''
    },
    transport: {
      transport: data.transport?.transport || '',
      vehicleNo: data.transport?.vehicleNo || '',
      station: data.transport?.station || '',
      ewayBillNo: data.transport?.ewayBillNo || '',
      grrNo: data.transport?.grrNo || ''
    },
    customer: {
      id: data.customerId ? String(data.customerId) : data.customer?.id || '',
      name: data.customer?.name || 'Walk-in Customer',
      gstin: data.customer?.gstin || '',
      address: data.customer?.address || '',
      state: data.customer?.state || '',
      phone: data.customer?.phone || '',
      email: data.customer?.email || ''
    },
    business: {
      businessName: business?.businessName || '',
      gstin: business?.gstin || '',
      pan: business?.pan || '',
      address: business?.address || '',
      state: business?.state || '',
      phone: business?.phone || '',
      email: business?.email || ''
    },
    items: calculation.items,
    grossAmount: calculation.grossAmount,
    discountAmount: calculation.discountAmount,
    taxableAmount: calculation.taxableAmount,
    cgst: calculation.cgst,
    sgst: calculation.sgst,
    igst: calculation.igst,
    totalTax: calculation.totalTax,
    grandTotal: calculation.grandTotal,
    roundOff: calculation.roundOff,
    netTotal: calculation.netTotal,
    notes: data.notes || business?.invoiceSettings?.defaultNotes || '',
    terms: data.terms || business?.invoiceSettings?.defaultTerms || '',
    bankDetails: data.bankDetails || business?.bankDetails || {}
  };

  const invoice = await Invoice.create(invoiceDoc);
  return invoice.toJSON();
}

/**
 * Updates a DRAFT invoice only. 409 Conflict if not Draft.
 */
export async function updateDraftInvoice(userId, invoiceId, data) {
  const existing = await Invoice.findOne({ _id: invoiceId, userId });
  if (!existing) {
    throw new AppError('Invoice not found', 404, 'INVOICE_NOT_FOUND');
  }

  if (existing.status !== 'Draft') {
    throw new AppError(
      `Only draft invoices can be edited (current status: ${existing.status}).`,
      409,
      'INVOICE_NOT_DRAFT'
    );
  }

  // Security: verify customerId belongs to this user when it changes
  if (data.customerId) {
    const ownedCustomer = await getOwnedCustomer(userId, String(data.customerId));
    if (!ownedCustomer) {
      throw new AppError('Customer not found or access denied.', 404, 'CUSTOMER_NOT_FOUND');
    }
    if (ownedCustomer.isArchived) {
      throw new AppError('Cannot assign an archived customer to an invoice.', 422, 'CUSTOMER_ARCHIVED');
    }
  }

  const business = await BusinessProfile.findOne({ userId });
  const sellerState = business?.state || existing.business?.state || '';
  const customerState = data.placeOfSupply || data.customer?.state || existing.placeOfSupply || sellerState;
  const taxType = determineTaxType(sellerState, customerState);

  const items = data.items !== undefined ? data.items : existing.items;
  const calculation = calculateInvoiceTotal(items, taxType);

  const updateFields = {
    ...data,
    status: 'Draft', // Status cannot be escalated via update
    invoiceNumber: existing.invoiceNumber || '', // Number cannot be altered via update
    taxType,
    placeOfSupply: customerState,
    items: calculation.items,
    grossAmount: calculation.grossAmount,
    discountAmount: calculation.discountAmount,
    taxableAmount: calculation.taxableAmount,
    cgst: calculation.cgst,
    sgst: calculation.sgst,
    igst: calculation.igst,
    totalTax: calculation.totalTax,
    grandTotal: calculation.grandTotal,
    roundOff: calculation.roundOff,
    netTotal: calculation.netTotal,
    updatedAt: new Date()
  };

  if (data.customer) {
    updateFields.customer = {
      ...existing.customer?.toObject?.() || existing.customer,
      ...data.customer,
      id: data.customerId ? String(data.customerId) : data.customer.id || existing.customer?.id || ''
    };
  }

  delete updateFields.userId;
  delete updateFields._id;
  delete updateFields.id;

  const updated = await Invoice.findOneAndUpdate(
    { _id: invoiceId, userId },
    { $set: updateFields },
    { new: true, runValidators: true }
  );

  return updated.toJSON();
}

/**
 * Deletes a DRAFT invoice only. 409 Conflict if not Draft.
 */
export async function deleteDraftInvoice(userId, invoiceId) {
  const existing = await Invoice.findOne({ _id: invoiceId, userId });
  if (!existing) {
    throw new AppError('Invoice not found', 404, 'INVOICE_NOT_FOUND');
  }

  if (existing.status !== 'Draft') {
    throw new AppError(
      `Only draft invoices can be deleted (current status: ${existing.status}).`,
      409,
      'INVOICE_NOT_DRAFT'
    );
  }

  await Invoice.deleteOne({ _id: invoiceId, userId });
  return { success: true };
}

/**
 * Validates, allocates sequential invoice number atomically, and locks into Issued status.
 */
export async function issueInvoice(userId, invoiceId) {
  const existing = await Invoice.findOne({ _id: invoiceId, userId });
  if (!existing) {
    throw new AppError('Invoice not found', 404, 'INVOICE_NOT_FOUND');
  }

  if (existing.status !== 'Draft') {
    throw new AppError(
      `Invoice has already been issued (current status: ${existing.status}).`,
      409,
      'INVOICE_ALREADY_ISSUED'
    );
  }

  // Business Rules Validation
  const fields = {};

  if (!existing.items || existing.items.length === 0) {
    fields.items = 'At least one line item is required to issue an invoice.';
  }

  if (!existing.netTotal || existing.netTotal <= 0) {
    fields.netTotal = 'Invoice grand total must be greater than zero to be issued.';
  }

  if (!existing.customer?.name || !existing.customer.name.trim()) {
    fields['customer.name'] = 'Customer name is required to issue an invoice.';
  }

  if (!existing.placeOfSupply || !existing.placeOfSupply.trim()) {
    fields.placeOfSupply = 'Place of supply is required to issue an invoice.';
  }

  // GSTIN validation if provided
  const gstin = existing.customer?.gstin?.trim()?.toUpperCase();
  if (gstin) {
    if (!GSTIN_REGEX.test(gstin)) {
      fields['customer.gstin'] = 'Customer GSTIN format is invalid.';
    } else {
      const stateCode = gstin.slice(0, 2);
      const mappedState = getStateByCode(stateCode);
      if (!mappedState) {
        fields['customer.gstin'] = `GSTIN state code "${stateCode}" is invalid.`;
      }
    }
  }

  if (Object.keys(fields).length > 0) {
    throw new AppError(
      'Invoice cannot be issued due to business rule validation failures.',
      422,
      'ISSUE_VALIDATION_FAILED',
      null,
      fields
    );
  }

  // Fetch business profile settings for numbering and issue-time snapshot
  const business = await BusinessProfile.findOne({ userId });
  const prefix = business?.invoiceSettings?.invoicePrefix;
  const startingNumber = business?.invoiceSettings?.startingNumber || 1;

  // Snapshot seller details, bank details, and default terms at issue time
  const existingBusiness = existing.business?.toObject?.() || existing.business || {};
  const businessSnapshot = business
    ? {
        businessName: business.businessName || existingBusiness.businessName || '',
        gstin: business.gstin || existingBusiness.gstin || '',
        pan: business.pan || existingBusiness.pan || '',
        address: business.address || existingBusiness.address || '',
        state: business.state || existingBusiness.state || '',
        phone: business.phone || existingBusiness.phone || '',
        email: business.email || existingBusiness.email || ''
      }
    : existingBusiness;

  const existingBank = existing.bankDetails?.toObject?.() || existing.bankDetails || {};
  const profileBank = business?.bankDetails?.toObject?.() || business?.bankDetails || {};
  const bankSnapshot = {
    accountName: existingBank.accountName || profileBank.accountName || '',
    accountNumber: existingBank.accountNumber || profileBank.accountNumber || '',
    bankName: existingBank.bankName || profileBank.bankName || '',
    ifscCode: existingBank.ifscCode || profileBank.ifscCode || '',
    branch: existingBank.branch || profileBank.branch || '',
    upiId: existingBank.upiId || profileBank.upiId || ''
  };

  const termsSnapshot = existing.terms || business?.invoiceSettings?.defaultTerms || '';

  // Allocate atomic number
  const invoiceNumber = await allocateNextInvoiceNumber(userId, prefix, startingNumber);

  const today = new Date().toISOString().slice(0, 10);
  const updated = await Invoice.findOneAndUpdate(
    { _id: invoiceId, userId, status: 'Draft' },
    {
      $set: {
        invoiceNumber,
        status: 'Issued',
        invoiceDate: existing.invoiceDate || today,
        business: businessSnapshot,
        bankDetails: bankSnapshot,
        terms: termsSnapshot,
        updatedAt: new Date()
      }
    },
    { new: true }
  );

  if (!updated) {
    throw new AppError('Failed to issue invoice. Concurrent modification detected.', 409, 'CONCURRENT_UPDATE');
  }

  return updated.toJSON();
}

/**
 * Cancel an Issued invoice.
 */
export async function cancelInvoice(userId, invoiceId) {
  const existing = await Invoice.findOne({ _id: invoiceId, userId });
  if (!existing) {
    throw new AppError('Invoice not found', 404, 'INVOICE_NOT_FOUND');
  }

  if (existing.status === 'Draft') {
    throw new AppError('Draft invoices should be deleted, not cancelled.', 409, 'INVALID_TRANSITION');
  }

  if (existing.status === 'Paid') {
    throw new AppError('Paid invoices cannot be cancelled directly. Mark unpaid first.', 409, 'INVALID_TRANSITION');
  }

  if (existing.status === 'Cancelled') {
    throw new AppError('Invoice is already cancelled.', 409, 'ALREADY_CANCELLED');
  }

  if (existing.status !== 'Issued') {
    throw new AppError(`Cannot cancel invoice in status "${existing.status}".`, 409, 'INVALID_TRANSITION');
  }

  const updated = await Invoice.findOneAndUpdate(
    { _id: invoiceId, userId },
    { $set: { status: 'Cancelled', updatedAt: new Date() } },
    { new: true }
  );

  return updated.toJSON();
}

/**
 * Mark an Issued invoice as Paid.
 */
export async function markInvoicePaid(userId, invoiceId) {
  const existing = await Invoice.findOne({ _id: invoiceId, userId });
  if (!existing) {
    throw new AppError('Invoice not found', 404, 'INVOICE_NOT_FOUND');
  }

  if (existing.status === 'Draft') {
    throw new AppError('Draft invoices must be issued before marking as paid.', 409, 'INVALID_TRANSITION');
  }

  if (existing.status === 'Cancelled') {
    throw new AppError('Cancelled invoices cannot be marked as paid.', 409, 'INVALID_TRANSITION');
  }

  if (existing.status === 'Paid') {
    return existing.toJSON();
  }

  if (existing.status !== 'Issued') {
    throw new AppError(`Cannot mark invoice paid in status "${existing.status}".`, 409, 'INVALID_TRANSITION');
  }

  const updated = await Invoice.findOneAndUpdate(
    { _id: invoiceId, userId },
    { $set: { status: 'Paid', updatedAt: new Date() } },
    { new: true }
  );

  return updated.toJSON();
}

/**
 * Mark a Paid invoice back to Issued (unpaid).
 */
export async function markInvoiceUnpaid(userId, invoiceId) {
  const existing = await Invoice.findOne({ _id: invoiceId, userId });
  if (!existing) {
    throw new AppError('Invoice not found', 404, 'INVOICE_NOT_FOUND');
  }

  if (existing.status !== 'Paid') {
    throw new AppError(`Only paid invoices can be marked unpaid (current status: ${existing.status}).`, 409, 'INVALID_TRANSITION');
  }

  const updated = await Invoice.findOneAndUpdate(
    { _id: invoiceId, userId },
    { $set: { status: 'Issued', updatedAt: new Date() } },
    { new: true }
  );

  return updated.toJSON();
}

/**
 * Duplicates an invoice into a NEW DRAFT (no invoice number consumed).
 */
export async function duplicateInvoice(userId, invoiceId) {
  const existing = await Invoice.findOne({ _id: invoiceId, userId });
  if (!existing) {
    throw new AppError('Source invoice not found', 404, 'INVOICE_NOT_FOUND');
  }

  const today = new Date().toISOString().slice(0, 10);
  const duplicateData = existing.toObject();

  delete duplicateData._id;
  delete duplicateData.id;
  delete duplicateData.createdAt;
  delete duplicateData.updatedAt;

  duplicateData.invoiceNumber = ''; // New draft has no number
  duplicateData.invoiceDate = today;
  duplicateData.status = 'Draft';

  const duplicated = await Invoice.create(duplicateData);
  return duplicated.toJSON();
}
