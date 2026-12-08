import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  INVOICE_DOC_COLUMNS,
  INVOICE_DOC_FONT,
  INVOICE_DOC_LABELS,
  INVOICE_DOC_PAGE,
  formatDocNumber,
  getInvoicePdfFilename,
  prepareInvoiceDocumentData,
} from '../components/invoice/document/invoiceDocumentSpec';

/**
 * Pure PDF generation utility.
 * Consumes the shared invoiceDocumentSpec so the PDF matches InvoiceDocument.jsx 1:1.
 * Supports options.action: 'download' | 'blob' | 'arraybuffer'
 */
export function generateInvoicePDF(invoice, options = { action: 'download' }) {
  if (!invoice) throw new Error('Invoice data is required for PDF generation.');

  const data = prepareInvoiceDocumentData(invoice);
  const {
    watermark,
    seller,
    meta,
    billedTo,
    shippedTo,
    items,
    taxableSubtotal,
    taxLines,
    roundOff,
    grandTotal,
    showDecimals,
    rupeesInWords,
    bankDetails,
    termsList,
    notes,
  } = data;

  const fmt = (val) => formatDocNumber(val, showDecimals);

  const doc = new jsPDF({
    orientation: INVOICE_DOC_PAGE.orientation,
    unit: 'mm',
    format: INVOICE_DOC_PAGE.format,
  });

  const pageWidth = INVOICE_DOC_PAGE.widthMm;
  const pageHeight = INVOICE_DOC_PAGE.heightMm;
  const m = INVOICE_DOC_PAGE.marginMm;
  const cw = INVOICE_DOC_PAGE.contentWidthMm;
  const font = INVOICE_DOC_FONT.pdfFamily;

  const drawWatermark = () => {
    if (!watermark) return;
    doc.saveGraphicsState();
    doc.setFont(font, 'bold');
    doc.setFontSize(54);
    doc.setTextColor(225, 225, 225);
    doc.text(watermark, pageWidth / 2, pageHeight / 2, {
      align: 'center',
      angle: 28,
    });
    doc.restoreGraphicsState();
  };

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.25);
  doc.setTextColor(0, 0, 0);

  drawWatermark();

  let y = m;
  const topY = m;

  // ── SECTION 1: HEADER ROW ─────────────────────────────────────────────────
  doc.setFont(font, 'bold');
  doc.setFontSize(INVOICE_DOC_FONT.smallPt);
  doc.text(`${INVOICE_DOC_LABELS.gstinPrefix}${seller.gstin}`, m + 3, y + 4.5);

  y += 6;
  const titleText = INVOICE_DOC_LABELS.title;
  doc.setFont(font, 'bold');
  doc.setFontSize(INVOICE_DOC_FONT.smallPt);
  doc.text(titleText, pageWidth / 2, y, { align: 'center' });
  const titleW = doc.getTextWidth(titleText);
  doc.line(pageWidth / 2 - titleW / 2, y + 0.6, pageWidth / 2 + titleW / 2, y + 0.6);

  y += 6.5;
  doc.setFont(font, 'bold');
  doc.setFontSize(INVOICE_DOC_FONT.businessNamePt);
  doc.text(seller.businessName || '', pageWidth / 2, y, { align: 'center' });

  y += 5;
  doc.setFont(font, 'normal');
  doc.setFontSize(INVOICE_DOC_FONT.bodyPt);
  if (seller.address) {
    const addrLines = doc.splitTextToSize(seller.address, cw - 10);
    doc.text(addrLines, pageWidth / 2, y, { align: 'center' });
    y += addrLines.length * 4.2;
  }
  doc.text(`${INVOICE_DOC_LABELS.mobilePrefix}${seller.phone}`, pageWidth / 2, y, {
    align: 'center',
  });
  y += 3;

  // Bottom border of Section 1
  doc.line(m, y, m + cw, y);

  // ── SECTION 2: META & TRANSPORT (2 EQUAL COLUMNS) ─────────────────────────
  const halfW = cw / 2;
  const sec2StartY = y;
  doc.setFontSize(INVOICE_DOC_FONT.smallPt);

  const leftMetaLines = [
    { label: INVOICE_DOC_LABELS.invoiceNo, val: meta.invoiceNo, boldVal: true },
    { label: INVOICE_DOC_LABELS.dated, val: meta.dated },
    { label: INVOICE_DOC_LABELS.placeOfSupply, val: meta.placeOfSupply },
    { label: INVOICE_DOC_LABELS.reverseCharge, val: meta.reverseCharge },
    { label: INVOICE_DOC_LABELS.grrNo, val: meta.grrNo },
  ];

  const rightMetaLines = [
    { label: INVOICE_DOC_LABELS.transport, val: meta.transport },
    { label: INVOICE_DOC_LABELS.vehicleNo, val: meta.vehicleNo },
    { label: INVOICE_DOC_LABELS.station, val: meta.station },
    { label: INVOICE_DOC_LABELS.ewayBillNo, val: meta.ewayBillNo },
  ];

  let ly = sec2StartY + 4.5;
  for (const row of leftMetaLines) {
    doc.setFont(font, 'normal');
    doc.text(row.label, m + 3, ly);
    const lw = doc.getTextWidth(row.label);
    doc.setFont(font, row.boldVal ? 'bold' : 'normal');
    doc.text(String(row.val || ''), m + 3 + lw, ly);
    ly += 4.3;
  }

  let ry = sec2StartY + 4.5;
  for (const row of rightMetaLines) {
    doc.setFont(font, 'normal');
    doc.text(`${row.label}${row.val || ''}`, m + halfW + 3, ry);
    ry += 4.3;
  }

  y = Math.max(ly, ry) - 1;
  doc.line(m + halfW, sec2StartY, m + halfW, y);
  doc.line(m, y, m + cw, y);

  // ── SECTION 3: BILLED TO & SHIPPED TO (MIN HEIGHT 40MM) ───────────────────
  const sec3StartY = y;
  const drawParty = (party, heading, xStart) => {
    let py = sec3StartY + 4.5;
    doc.setFont(font, 'bold');
    doc.setFontSize(INVOICE_DOC_FONT.bodyPt);
    doc.text(heading, xStart + 3, py);
    py += 4.5;

    if (party.name) {
      doc.setFont(font, 'bold');
      const nameLines = doc.splitTextToSize(party.name, halfW - 6);
      doc.text(nameLines, xStart + 3, py);
      py += nameLines.length * 4.2;
    }

    if (party.address) {
      doc.setFont(font, 'normal');
      const addrLines = doc.splitTextToSize(party.address, halfW - 6);
      doc.text(addrLines, xStart + 3, py);
      py += addrLines.length * 4.2;
    }
    return py;
  };

  const bEnd = drawParty(billedTo, INVOICE_DOC_LABELS.billedTo, m);
  const sEnd = drawParty(shippedTo, INVOICE_DOC_LABELS.shippedTo, m + halfW);

  const sec3EndY = Math.max(
    sec3StartY + INVOICE_DOC_PAGE.partyBoxMinHeightMm,
    Math.max(bEnd, sEnd) + 7
  );

  doc.setFont(font, 'normal');
  doc.setFontSize(INVOICE_DOC_FONT.smallPt);
  doc.text(
    `${INVOICE_DOC_LABELS.partyGstinPrefix}${billedTo.gstin || INVOICE_DOC_LABELS.unregistered}`,
    m + 3,
    sec3EndY - 2.5
  );
  doc.text(
    `${INVOICE_DOC_LABELS.partyGstinPrefix}${shippedTo.gstin || INVOICE_DOC_LABELS.unregistered}`,
    m + halfW + 3,
    sec3EndY - 2.5
  );

  doc.line(m + halfW, sec3StartY, m + halfW, sec3EndY);
  doc.line(m, sec3EndY, m + cw, sec3EndY);
  y = sec3EndY;

  // Draw outer box for top sections on page 1
  doc.line(m, topY, m + cw, topY);
  doc.line(m, topY, m, y);
  doc.line(m + cw, topY, m + cw, y);

  // ── SECTION 4: ITEMS TABLE ────────────────────────────────────────────────
  const colWidths = INVOICE_DOC_COLUMNS.map((c) => (cw * c.widthPct) / 100);
  const colX = [m];
  for (let i = 0; i < colWidths.length; i++) {
    colX.push(colX[i] + colWidths[i]);
  }

  const columnStyles = {};
  INVOICE_DOC_COLUMNS.forEach((col, i) => {
    columnStyles[i] = {
      cellWidth: colWidths[i],
      halign: col.align,
    };
  });

  const tableBody = items.map((it) => [
    String(it.sn),
    it.description,
    it.hsnSac,
    String(it.quantity),
    it.unit,
    fmt(it.rate),
    fmt(it.amount),
  ]);

  let currentPageStartY = y;

  autoTable(doc, {
    startY: y,
    margin: { left: m, right: m, top: m, bottom: m },
    tableWidth: cw,
    showHead: 'everyPage',
    theme: 'plain',
    head: [INVOICE_DOC_COLUMNS.map((c) => c.label)],
    body: tableBody,
    styles: {
      font,
      fontSize: INVOICE_DOC_FONT.smallPt,
      textColor: [0, 0, 0],
      cellPadding: { top: 1.5, bottom: 1.5, left: 1.5, right: 1.5 },
      lineColor: [0, 0, 0],
      lineWidth: 0,
      valign: 'top',
      overflow: 'linebreak',
    },
    headStyles: {
      fontStyle: 'bold',
      textColor: [0, 0, 0],
      valign: 'middle',
      cellPadding: { top: 2, bottom: 2, left: 1.5, right: 1.5 },
    },
    columnStyles,
    didDrawCell: (hookData) => {
      const { cell, section, column } = hookData;
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.25);

      // Vertical right border for every column except last (outer border handles last)
      if (column.index < INVOICE_DOC_COLUMNS.length - 1) {
        doc.line(cell.x + cell.width, cell.y, cell.x + cell.width, cell.y + cell.height);
      }

      // Header bottom border (and top border on continuation pages)
      if (section === 'head') {
        doc.line(cell.x, cell.y + cell.height, cell.x + cell.width, cell.y + cell.height);
        if (hookData.pageNumber > 1) {
          doc.line(cell.x, cell.y, cell.x + cell.width, cell.y);
        }
      }
    },
    willDrawPage: (hookData) => {
      if (hookData.pageNumber > 1) {
        drawWatermark();
        currentPageStartY = m;
      }
    },
    didDrawPage: (hookData) => {
      // Draw outer left/right border for the table portion on this page
      const tableBottomY = hookData.cursor ? hookData.cursor.y : pageHeight - m;
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.25);
      doc.line(m, currentPageStartY, m, tableBottomY);
      doc.line(m + cw, currentPageStartY, m + cw, tableBottomY);
    },
  });

  y = doc.lastAutoTable.finalY;

  // Estimate height of Section 5 (Tax + Grand Total) + Section 6 (Words + Bank + Terms)
  const taxRowsCount = 1 + taxLines.length + (Math.abs(roundOff) >= 0.005 ? 1 : 0);
  const sec5Height = taxRowsCount * 4.8 + 7; // tax rows + grand total row
  const bankHeight = bankDetails.hasBankDetails ? 15 : 0;
  const termsHeight = Math.max(30, 8 + termsList.length * 4.2 + (notes ? 10 : 0));
  const sec6Height = 7 + bankHeight + termsHeight;
  const footerTotalHeight = sec5Height + sec6Height;

  const maxBottomY = pageHeight - m;
  if (y + footerTotalHeight > maxBottomY) {
    // Close bottom border on current page before breaking
    doc.line(m, y, m + cw, y);
    doc.addPage();
    drawWatermark();
    y = m;
    doc.line(m, y, m + cw, y);
  } else {
    // Stretch blank vertical column lines down so totals sit cleanly near page bottom
    const targetFooterStartY = maxBottomY - footerTotalHeight;
    if (targetFooterStartY > y) {
      for (let i = 0; i < colX.length; i++) {
        doc.line(colX[i], y, colX[i], targetFooterStartY);
      }
      y = targetFooterStartY;
    }
  }

  // ── SECTION 5: TAX AND TOTAL BLOCK ────────────────────────────────────────
  const sec5StartY = y;
  doc.line(m, y, m + cw, y);

  // Taxable subtotal (Amount column only)
  doc.setFont(font, 'bold');
  doc.setFontSize(INVOICE_DOC_FONT.smallPt);
  doc.text(fmt(taxableSubtotal), colX[7] - 1.5, y + 3.8, { align: 'right' });
  y += 5;

  // Tax lines (Description right-aligned | @ in Qty/Unit | Rate in Price | Amount)
  doc.setFont(font, 'normal');
  for (const tl of taxLines) {
    doc.text(tl.label, colX[2] - 1.5, y + 3.4, { align: 'right' });
    doc.text('@', (colX[3] + colX[5]) / 2, y + 3.4, { align: 'center' });
    doc.text(tl.ratePct, colX[6] - 1.5, y + 3.4, { align: 'right' });
    doc.text(fmt(tl.amount), colX[7] - 1.5, y + 3.4, { align: 'right' });
    y += 4.6;
  }

  // Round off (if non-zero)
  if (Math.abs(roundOff) >= 0.005) {
    doc.text(INVOICE_DOC_LABELS.roundOff, colX[2] - 1.5, y + 3.4, { align: 'right' });
    doc.text(fmt(roundOff), colX[7] - 1.5, y + 3.4, { align: 'right' });
    y += 4.6;
  }

  // Vertical column borders through tax rows
  for (let i = 0; i < colX.length; i++) {
    doc.line(colX[i], sec5StartY, colX[i], y);
  }

  // GRAND TOTAL row
  doc.line(m, y, m + cw, y);
  const gtRowH = 6.5;
  doc.setFont(font, 'bold');
  doc.setFontSize(INVOICE_DOC_FONT.bodyPt);
  doc.text(INVOICE_DOC_LABELS.grandTotal, (m + colX[6]) / 2, y + 4.5, { align: 'center' });
  doc.text(fmt(grandTotal), colX[7] - 1.5, y + 4.5, { align: 'right' });
  doc.line(m, y, m, y + gtRowH);
  doc.line(colX[6], y, colX[6], y + gtRowH);
  doc.line(m + cw, y, m + cw, y + gtRowH);
  y += gtRowH;
  doc.line(m, y, m + cw, y);

  // ── SECTION 6: WORDS, BANK DETAILS, TERMS & SIGNATORY ─────────────────────
  // Rupees in words
  const wordsStartY = y;
  doc.setFont(font, 'bold');
  doc.setFontSize(INVOICE_DOC_FONT.smallPt);
  const wordsLines = doc.splitTextToSize(
    `${INVOICE_DOC_LABELS.rupeesInWords}${rupeesInWords}`,
    cw - 6
  );
  doc.text(wordsLines, m + 3, y + 4.2);
  y += Math.max(6.5, wordsLines.length * 4 + 2.5);
  doc.line(m, wordsStartY, m, y);
  doc.line(m + cw, wordsStartY, m + cw, y);
  doc.line(m, y, m + cw, y);

  // Bank details (omitted if none)
  if (bankDetails.hasBankDetails) {
    const bankStartY = y;
    let by = y + 4.2;
    doc.setFont(font, 'bold');
    doc.text(`${INVOICE_DOC_LABELS.bankDetails}${bankDetails.bankName}`, m + 3, by);
    by += 4.2;
    doc.setFont(font, 'normal');
    const acLine = `${INVOICE_DOC_LABELS.acNo}${bankDetails.accountNumber}${
      bankDetails.ifscCode ? `, ${INVOICE_DOC_LABELS.ifscPrefix}${bankDetails.ifscCode}` : ''
    }`;
    doc.text(acLine, m + 3, by);
    by += 4.2;

    if (bankDetails.branch || bankDetails.upiId) {
      const extraLine = [
        bankDetails.branch ? `${INVOICE_DOC_LABELS.branchPrefix}${bankDetails.branch}` : '',
        bankDetails.upiId ? `${INVOICE_DOC_LABELS.upiPrefix}${bankDetails.upiId}` : '',
      ]
        .filter(Boolean)
        .join(', ');
      doc.text(extraLine, m + 3, by);
      by += 4.2;
    }

    y = by - 1;
    doc.line(m, bankStartY, m, y);
    doc.line(m + cw, bankStartY, m + cw, y);
    doc.line(m, y, m + cw, y);
  }

  // Last row: Terms & Condition + Note (left) | Receiver's & Authorised Signatory (right)
  const lastStartY = y;
  const leftTermW = cw * 0.58;
  const splitX = m + leftTermW;

  let ty = lastStartY + 4.5;
  doc.setFont(font, 'bold');
  doc.setFontSize(INVOICE_DOC_FONT.smallPt);
  doc.text(INVOICE_DOC_LABELS.termsHeading, m + 3, ty);
  const thW = doc.getTextWidth(INVOICE_DOC_LABELS.termsHeading);
  doc.line(m + 3, ty + 0.5, m + 3 + thW, ty + 0.5);
  ty += 4.5;

  doc.setFont(font, 'normal');
  for (const line of termsList) {
    const wrapped = doc.splitTextToSize(line, leftTermW - 6);
    doc.text(wrapped, m + 3, ty);
    ty += wrapped.length * 3.8;
  }

  if (notes) {
    ty += 2;
    const noteText = `${INVOICE_DOC_LABELS.notePrefix}${notes}`;
    const wrappedNote = doc.splitTextToSize(noteText, leftTermW - 6);
    doc.text(wrappedNote, m + 3, ty);
    ty += wrappedNote.length * 3.8;
  }

  const lastEndY = Math.max(lastStartY + 32, ty + 3);

  // Right signature block
  doc.setFont(font, 'normal');
  doc.text(INVOICE_DOC_LABELS.receiversSignature, splitX + 3, lastStartY + 4.5);

  doc.setFont(font, 'bold');
  doc.text(
    `${INVOICE_DOC_LABELS.forPrefix}${seller.businessName}`,
    m + cw - 3,
    lastEndY - 13,
    { align: 'right' }
  );
  doc.text(INVOICE_DOC_LABELS.authorisedSignatory, m + cw - 3, lastEndY - 2.5, {
    align: 'right',
  });
  const authW = doc.getTextWidth(INVOICE_DOC_LABELS.authorisedSignatory);
  doc.line(m + cw - 3 - authW, lastEndY - 2, m + cw - 3, lastEndY - 2);

  // Borders for last row
  doc.line(m, lastStartY, m, lastEndY);
  doc.line(splitX, lastStartY, splitX, lastEndY);
  doc.line(m + cw, lastStartY, m + cw, lastEndY);
  doc.line(m, lastEndY, m + cw, lastEndY);

  if (options.action === 'blob') {
    return doc.output('blob');
  }
  if (options.action === 'arraybuffer') {
    return doc.output('arraybuffer');
  }

  doc.save(getInvoicePdfFilename(invoice.invoiceNumber));
  return null;
}

export default generateInvoicePDF;
