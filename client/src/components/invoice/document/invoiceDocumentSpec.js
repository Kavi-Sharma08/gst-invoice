import { numberToWords } from '../../../utils/currency';

/**
 * Shared Invoice Document Specification
 * Consumed by both InvoiceDocument.jsx (HTML / Print) and generateInvoicePDF.js (jsPDF)
 * so on-screen, print, and PDF outputs share exact geometry, typography, labels, and formatting.
 */

// Date format constant — change to 'DD-MM-YYYY' if 4-digit year is ever needed
export const INVOICE_DOC_DATE_FORMAT = 'DD-MM-YY';

export const INVOICE_DOC_FONT = {
  cssFamily: "Arial, Helvetica, 'Liberation Sans', sans-serif",
  pdfFamily: 'helvetica',
  bodyPt: 10,
  smallPt: 9,
  businessNamePt: 18,
};

export const INVOICE_DOC_PAGE = {
  format: 'a4',
  orientation: 'portrait',
  widthMm: 210,
  heightMm: 297,
  marginMm: 10,
  contentWidthMm: 190, // 210 - 2*10
  partyBoxMinHeightMm: 40,
  itemsAreaMinHeightMm: 95,
};

// Exact column order and relative widths (sum = 100%)
export const INVOICE_DOC_COLUMNS = [
  { key: 'sn', label: 'S.N', widthPct: 5, align: 'center' },
  { key: 'description', label: 'Description of Goods', widthPct: 30, align: 'left' },
  { key: 'hsn', label: 'HSN/SAC\nCode', widthPct: 12, align: 'center' },
  { key: 'quantity', label: 'Quantity', widthPct: 12, align: 'right' },
  { key: 'unit', label: 'Unit', widthPct: 8, align: 'center' },
  { key: 'price', label: 'Price', widthPct: 14, align: 'right' },
  { key: 'amount', label: 'Amount', widthPct: 19, align: 'right' },
];

export const INVOICE_DOC_LABELS = {
  title: 'TAX INVOICE',
  gstinPrefix: 'GSTIN :- ',
  mobilePrefix: 'Mob No.:- ',
  invoiceNo: 'Invoice No :- ',
  dated: 'Dated :- ',
  placeOfSupply: 'Place of Supply :- ',
  reverseCharge: 'Reverse charge :- ',
  grrNo: 'GR/RR No. :- ',
  transport: 'Transport :- ',
  vehicleNo: 'Vehicle No :- ',
  station: 'Station :- ',
  ewayBillNo: 'E-Way Bill No :- ',
  billedTo: 'Billed to:-',
  shippedTo: 'Shipped to:-',
  partyGstinPrefix: 'GSTIN /UIN :- ',
  unregistered: 'Unregistered',
  addCgst: 'Add :- CGST',
  addSgst: 'Add :- SGST',
  addIgst: 'Add :- IGST',
  roundOff: 'Round off',
  grandTotal: 'GRAND TOTAL',
  rupeesInWords: 'RUPEES IN WORDS:- ',
  bankDetails: 'BANK DETAILS :- ',
  acNo: 'A/C NO :- ',
  ifscPrefix: 'RTGS/NEFT:- ',
  branchPrefix: 'Branch :- ',
  upiPrefix: 'UPI :- ',
  termsHeading: 'Terms & Condition',
  notePrefix: 'Note :- ',
  receiversSignature: "Receiver's Signature :-",
  forPrefix: 'For ',
  authorisedSignatory: 'Authorised Signatory',
  draft: 'Draft',
  draftWatermark: 'DRAFT',
  cancelledWatermark: 'CANCELLED',
};

/**
 * Formats a date into DD-MM-YY (or DD-MM-YYYY per INVOICE_DOC_DATE_FORMAT).
 * Accepts ISO YYYY-MM-DD, Date object, or already formatted DD-MM-YY.
 */
export function formatDocDate(dateInput) {
  if (!dateInput) return '';
  if (typeof dateInput === 'string') {
    const trimmed = dateInput.trim();
    // Already DD-MM-YY
    if (/^\d{2}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
    // ISO YYYY-MM-DD
    const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) {
      const [, yyyy, mm, dd] = isoMatch;
      const yy = INVOICE_DOC_DATE_FORMAT === 'DD-MM-YYYY' ? yyyy : yyyy.slice(-2);
      return `${dd}-${mm}-${yy}`;
    }
  }
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return String(dateInput);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = String(d.getFullYear());
  const yy = INVOICE_DOC_DATE_FORMAT === 'DD-MM-YYYY' ? yyyy : yyyy.slice(-2);
  return `${dd}-${mm}-${yy}`;
}

function hasPaise(val) {
  const n = Math.round((Number(val) || 0) * 100);
  return n % 100 !== 0;
}

/**
 * Formats a number using Indian digit grouping (1,46,556) without rupee symbol.
 * Uses 2 decimal places when showDecimals is true, otherwise 0 decimals.
 */
export function formatDocNumber(amount, showDecimals = false) {
  const num = Number(amount) || 0;
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(num);
}

/**
 * Formats amount in words uppercase without "RUPEES" (since "RUPEES IN WORDS:- " precedes it),
 * e.g. "THIRTY THOUSAND THREE HUNDRED TWENTY SIX ONLY" or "... AND TEN PAISE ONLY".
 */
export function formatRupeesInWords(amount) {
  const raw = numberToWords(amount);
  return raw
    .replace(/\s+Rupees\b/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

/**
 * Normalizes terms string into numbered lines ["1. ...", "2. ..."].
 * Automatically numbers lines that do not already start with a number prefix.
 */
export function formatTermsList(termsText) {
  if (!termsText || typeof termsText !== 'string') return [];
  const lines = termsText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  return lines.map((line, idx) => {
    if (/^\d+[\.\)]\s*/.test(line)) {
      return line;
    }
    return `${idx + 1}. ${line}`;
  });
}

function roundTwo(n) {
  return Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;
}

/**
 * Prepares normalized, ready-to-render document data from any invoice object
 * (draft, issued, legacy without new fields, or editor payload).
 */
export function prepareInvoiceDocumentData(invoice = {}) {
  const biz = invoice.business || {};
  const cust = invoice.customer || {};
  const ship = invoice.shipTo || {};
  const tr = invoice.transport || {};
  const bank = invoice.bankDetails || {};
  const status = invoice.status || 'Draft';
  const taxType = invoice.taxType === 'INTER' ? 'INTER' : 'INTRA';
  const isInterState = taxType === 'INTER';

  const hasCustomShipTo = Boolean(
    (ship.name && ship.name.trim()) ||
    (ship.address && ship.address.trim()) ||
    (ship.gstin && ship.gstin.trim())
  );

  const billedTo = {
    name: cust.name || '',
    address: cust.address || '',
    gstin: (cust.gstin || '').trim(),
  };

  const shippedTo = hasCustomShipTo
    ? {
        name: ship.name || billedTo.name,
        address: ship.address || billedTo.address,
        gstin: (ship.gstin || '').trim() || billedTo.gstin,
      }
    : { ...billedTo };

  const rawItems = Array.isArray(invoice.items) ? invoice.items : [];
  const normalizedItems = rawItems.map((it, idx) => {
    const qty = Number(it.quantity) || 0;
    const rate = Number(it.rate) || 0;
    const amount = roundTwo(qty * rate);
    const gstRate = Number(it.gstRate ?? 0);
    return {
      sn: idx + 1,
      description: it.description || '',
      hsnSac: it.hsnSac || '',
      quantity: qty,
      unit: (it.unit && String(it.unit).trim()) || 'Nos',
      rate,
      amount,
      gstRate,
      taxableAmount: it.taxableAmount !== undefined ? Number(it.taxableAmount) : amount,
      cgstAmount: Number(it.cgstAmount || 0),
      sgstAmount: Number(it.sgstAmount || 0),
      igstAmount: Number(it.igstAmount || 0),
    };
  });

  // Group tax lines by GST rate
  const rateGroups = new Map();
  for (const it of normalizedItems) {
    const key = it.gstRate;
    if (!rateGroups.has(key)) {
      rateGroups.set(key, { gstRate: key, taxable: 0, cgst: 0, sgst: 0, igst: 0 });
    }
    const g = rateGroups.get(key);
    g.taxable = roundTwo(g.taxable + it.taxableAmount);
    if (isInterState) {
      const itemIgst = it.igstAmount > 0 ? it.igstAmount : roundTwo((it.taxableAmount * key) / 100);
      g.igst = roundTwo(g.igst + itemIgst);
    } else {
      const half = roundTwo(key / 2);
      const itemCgst = it.cgstAmount > 0 ? it.cgstAmount : roundTwo((it.taxableAmount * half) / 100);
      const itemSgst = it.sgstAmount > 0 ? it.sgstAmount : roundTwo((it.taxableAmount * half) / 100);
      g.cgst = roundTwo(g.cgst + itemCgst);
      g.sgst = roundTwo(g.sgst + itemSgst);
    }
  }

  // If single rate group, align with authoritative invoice totals if present
  const taxLines = [];
  const groupsArr = Array.from(rateGroups.values());
  if (groupsArr.length === 1 && (invoice.cgst || invoice.sgst || invoice.igst)) {
    const g = groupsArr[0];
    if (isInterState) {
      taxLines.push({
        label: INVOICE_DOC_LABELS.addIgst,
        ratePct: `${Number(g.gstRate).toFixed(2)}%`,
        amount: roundTwo(invoice.igst ?? g.igst),
      });
    } else {
      const halfRate = (Number(g.gstRate) / 2).toFixed(2);
      taxLines.push({
        label: INVOICE_DOC_LABELS.addCgst,
        ratePct: `${halfRate}%`,
        amount: roundTwo(invoice.cgst ?? g.cgst),
      });
      taxLines.push({
        label: INVOICE_DOC_LABELS.addSgst,
        ratePct: `${halfRate}%`,
        amount: roundTwo(invoice.sgst ?? g.sgst),
      });
    }
  } else {
    for (const g of groupsArr) {
      if (isInterState) {
        taxLines.push({
          label: INVOICE_DOC_LABELS.addIgst,
          ratePct: `${Number(g.gstRate).toFixed(2)}%`,
          amount: g.igst,
        });
      } else {
        const halfRate = (Number(g.gstRate) / 2).toFixed(2);
        taxLines.push({
          label: INVOICE_DOC_LABELS.addCgst,
          ratePct: `${halfRate}%`,
          amount: g.cgst,
        });
        taxLines.push({
          label: INVOICE_DOC_LABELS.addSgst,
          ratePct: `${halfRate}%`,
          amount: g.sgst,
        });
      }
    }
  }

  const taxableSubtotal = roundTwo(
    invoice.taxableAmount !== undefined
      ? invoice.taxableAmount
      : normalizedItems.reduce((s, it) => s + it.taxableAmount, 0)
  );
  const roundOff = roundTwo(invoice.roundOff || 0);
  const grandTotal = roundTwo(
    invoice.netTotal !== undefined
      ? invoice.netTotal
      : invoice.grandTotal !== undefined
      ? invoice.grandTotal
      : taxableSubtotal + taxLines.reduce((s, t) => s + t.amount, 0) + roundOff
  );

  // Determine whether ANY amount on the invoice has paise
  const allAmounts = [
    taxableSubtotal,
    grandTotal,
    roundOff,
    ...normalizedItems.flatMap((it) => [it.rate, it.amount]),
    ...taxLines.map((t) => t.amount),
  ];
  const showDecimals = allAmounts.some(hasPaise);

  const hasBankDetails = Boolean(
    (bank.bankName && bank.bankName.trim()) ||
    (bank.accountNumber && bank.accountNumber.trim()) ||
    (bank.ifscCode && bank.ifscCode.trim()) ||
    (bank.branch && bank.branch.trim()) ||
    (bank.upiId && bank.upiId.trim())
  );

  const isDraft = status === 'Draft' || !invoice.invoiceNumber;
  const invoiceNoDisplay = isDraft ? INVOICE_DOC_LABELS.draft : String(invoice.invoiceNumber);

  return {
    status,
    watermark:
      status === 'Cancelled'
        ? INVOICE_DOC_LABELS.cancelledWatermark
        : status === 'Draft'
        ? INVOICE_DOC_LABELS.draftWatermark
        : null,
    seller: {
      businessName: biz.businessName || '',
      gstin: biz.gstin || '',
      address: biz.address || '',
      phone: biz.phone || '',
    },
    meta: {
      invoiceNo: invoiceNoDisplay,
      dated: formatDocDate(invoice.invoiceDate),
      placeOfSupply: (invoice.placeOfSupply || cust.state || biz.state || '').toUpperCase(),
      reverseCharge: invoice.reverseCharge === 'Y' ? 'Y' : 'N',
      grrNo: tr.grrNo || '',
      transport: tr.transport || '',
      vehicleNo: tr.vehicleNo || '',
      station: tr.station || '',
      ewayBillNo: tr.ewayBillNo || '',
    },
    billedTo,
    shippedTo,
    items: normalizedItems,
    taxableSubtotal,
    taxLines,
    roundOff,
    grandTotal,
    showDecimals,
    rupeesInWords: formatRupeesInWords(grandTotal),
    bankDetails: {
      hasBankDetails,
      bankName: bank.bankName || '',
      accountNumber: bank.accountNumber || '',
      ifscCode: bank.ifscCode || '',
      branch: bank.branch || '',
      upiId: bank.upiId || '',
    },
    termsList: formatTermsList(invoice.terms || ''),
    notes: (invoice.notes || '').trim(),
  };
}

/**
 * Generates PDF filename: Invoice-{number with / replaced by -}.pdf
 */
export function getInvoicePdfFilename(invoiceNumber) {
  const safeNum = (invoiceNumber ? String(invoiceNumber) : 'Draft').replace(/\//g, '-');
  return `Invoice-${safeNum}.pdf`;
}
