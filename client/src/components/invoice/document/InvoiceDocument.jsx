import React, { useMemo } from 'react';
import {
  INVOICE_DOC_COLUMNS,
  INVOICE_DOC_FONT,
  INVOICE_DOC_LABELS,
  INVOICE_DOC_PAGE,
  formatDocNumber,
  prepareInvoiceDocumentData,
} from './invoiceDocumentSpec';

/**
 * Unified Tax Invoice Document (HTML & Print).
 * Used identically on InvoiceDetails, CreateInvoice Preview, and window.print().
 * Matches generateInvoicePDF.js layout 1:1.
 */
export function InvoiceDocument({ invoice }) {
  const doc = useMemo(() => prepareInvoiceDocumentData(invoice), [invoice]);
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
  } = doc;

  const fmt = (val) => formatDocNumber(val, showDecimals);

  // Fill remaining vertical space when invoice has few items so tax block sits near bottom
  const fillerHeightMm = items.length <= 10 ? Math.max(20, 92 - items.length * 7) : 0;

  return (
    <div
      className="invoice-doc-sheet print-page"
      style={{
        position: 'relative',
        backgroundColor: '#FFFFFF',
        color: '#000000',
        fontFamily: INVOICE_DOC_FONT.cssFamily,
        fontSize: `${INVOICE_DOC_FONT.bodyPt}pt`,
        lineHeight: 1.35,
        width: '100%',
        maxWidth: '794px',
        margin: '0 auto',
        boxSizing: 'border-box',
      }}
    >
      {/* Diagonal DRAFT / CANCELLED watermark (only status mark permitted) */}
      {watermark && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            userSelect: 'none',
            overflow: 'hidden',
            zIndex: 10,
          }}
        >
          <span
            style={{
              fontSize: '64pt',
              fontWeight: 700,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: 'rgba(0, 0, 0, 0.08)',
              transform: 'rotate(-28deg)',
              whiteSpace: 'nowrap',
            }}
          >
            {watermark}
          </span>
        </div>
      )}

      {/* Single Outer Bordered Box */}
      <div
        style={{
          position: 'relative',
          zIndex: 1,
          border: '1px solid #000000',
          backgroundColor: '#FFFFFF',
          color: '#000000',
        }}
      >
        {/* ── SECTION 1: HEADER ROW ───────────────────────────────────────── */}
        <div
          style={{
            borderBottom: '1px solid #000000',
            padding: '6px 10px 10px',
            position: 'relative',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              marginBottom: '2px',
            }}
          >
            <div
              style={{
                fontSize: `${INVOICE_DOC_FONT.smallPt}pt`,
                fontWeight: 700,
              }}
            >
              {INVOICE_DOC_LABELS.gstinPrefix}
              {seller.gstin}
            </div>
            <div style={{ width: '1px' }} />
          </div>

          <div style={{ textAlign: 'center', marginBottom: '4px' }}>
            <span
              style={{
                fontSize: `${INVOICE_DOC_FONT.smallPt}pt`,
                fontWeight: 700,
                textDecoration: 'underline',
              }}
            >
              {INVOICE_DOC_LABELS.title}
            </span>
          </div>

          <div
            style={{
              textAlign: 'center',
              fontSize: `${INVOICE_DOC_FONT.businessNamePt}pt`,
              fontWeight: 700,
              lineHeight: 1.2,
              marginBottom: '4px',
            }}
          >
            {seller.businessName}
          </div>

          {seller.address && (
            <div
              style={{
                textAlign: 'center',
                fontSize: `${INVOICE_DOC_FONT.bodyPt}pt`,
                whiteSpace: 'pre-line',
              }}
            >
              {seller.address}
            </div>
          )}

          <div
            style={{
              textAlign: 'center',
              fontSize: `${INVOICE_DOC_FONT.bodyPt}pt`,
              marginTop: '1px',
            }}
          >
            {INVOICE_DOC_LABELS.mobilePrefix}
            {seller.phone}
          </div>
        </div>

        {/* ── SECTION 2: META & TRANSPORT (2 EQUAL COLUMNS) ───────────────── */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            borderBottom: '1px solid #000000',
            fontSize: `${INVOICE_DOC_FONT.smallPt}pt`,
          }}
        >
          <div
            style={{
              borderRight: '1px solid #000000',
              padding: '6px 10px',
              lineHeight: 1.45,
            }}
          >
            <div>
              {INVOICE_DOC_LABELS.invoiceNo}
              <span style={{ fontWeight: 700 }}>{meta.invoiceNo}</span>
            </div>
            <div>
              {INVOICE_DOC_LABELS.dated}
              {meta.dated}
            </div>
            <div>
              {INVOICE_DOC_LABELS.placeOfSupply}
              {meta.placeOfSupply}
            </div>
            <div>
              {INVOICE_DOC_LABELS.reverseCharge}
              {meta.reverseCharge}
            </div>
            <div>
              {INVOICE_DOC_LABELS.grrNo}
              {meta.grrNo}
            </div>
          </div>

          <div
            style={{
              padding: '6px 10px',
              lineHeight: 1.45,
            }}
          >
            <div>
              {INVOICE_DOC_LABELS.transport}
              {meta.transport}
            </div>
            <div>
              {INVOICE_DOC_LABELS.vehicleNo}
              {meta.vehicleNo}
            </div>
            <div>
              {INVOICE_DOC_LABELS.station}
              {meta.station}
            </div>
            <div>
              {INVOICE_DOC_LABELS.ewayBillNo}
              {meta.ewayBillNo}
            </div>
          </div>
        </div>

        {/* ── SECTION 3: BILLED TO & SHIPPED TO (2 EQUAL COLUMNS, MIN 40MM) ── */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            borderBottom: '1px solid #000000',
            minHeight: `${INVOICE_DOC_PAGE.partyBoxMinHeightMm}mm`,
            fontSize: `${INVOICE_DOC_FONT.bodyPt}pt`,
          }}
        >
          <div
            style={{
              borderRight: '1px solid #000000',
              padding: '6px 10px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <div style={{ fontWeight: 700, marginBottom: '2px' }}>
                {INVOICE_DOC_LABELS.billedTo}
              </div>
              {billedTo.name && (
                <div style={{ fontWeight: 700 }}>{billedTo.name}</div>
              )}
              {billedTo.address && (
                <div style={{ whiteSpace: 'pre-line', marginTop: '2px' }}>
                  {billedTo.address}
                </div>
              )}
            </div>
            <div style={{ marginTop: '8px', fontSize: `${INVOICE_DOC_FONT.smallPt}pt` }}>
              {INVOICE_DOC_LABELS.partyGstinPrefix}
              {billedTo.gstin || INVOICE_DOC_LABELS.unregistered}
            </div>
          </div>

          <div
            style={{
              padding: '6px 10px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <div style={{ fontWeight: 700, marginBottom: '2px' }}>
                {INVOICE_DOC_LABELS.shippedTo}
              </div>
              {shippedTo.name && (
                <div style={{ fontWeight: 700 }}>{shippedTo.name}</div>
              )}
              {shippedTo.address && (
                <div style={{ whiteSpace: 'pre-line', marginTop: '2px' }}>
                  {shippedTo.address}
                </div>
              )}
            </div>
            <div style={{ marginTop: '8px', fontSize: `${INVOICE_DOC_FONT.smallPt}pt` }}>
              {INVOICE_DOC_LABELS.partyGstinPrefix}
              {shippedTo.gstin || INVOICE_DOC_LABELS.unregistered}
            </div>
          </div>
        </div>

        {/* ── SECTION 4 & 5: ITEMS TABLE + TAX & GRAND TOTAL BLOCK ─────────── */}
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            tableLayout: 'fixed',
            fontSize: `${INVOICE_DOC_FONT.smallPt}pt`,
            color: '#000000',
          }}
        >
          <colgroup>
            {INVOICE_DOC_COLUMNS.map((col) => (
              <col key={col.key} style={{ width: `${col.widthPct}%` }} />
            ))}
          </colgroup>

          <thead>
            <tr>
              {INVOICE_DOC_COLUMNS.map((col, idx) => (
                <th
                  key={col.key}
                  style={{
                    borderBottom: '1px solid #000000',
                    borderRight:
                      idx < INVOICE_DOC_COLUMNS.length - 1 ? '1px solid #000000' : 'none',
                    padding: '5px 4px',
                    textAlign: col.align,
                    fontWeight: 700,
                    verticalAlign: 'middle',
                    whiteSpace: 'pre-line',
                    color: '#000000',
                  }}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {items.map((it) => (
              <tr key={it.sn} style={{ breakInside: 'avoid' }}>
                <td
                  style={{
                    borderRight: '1px solid #000000',
                    padding: '4px 4px',
                    textAlign: 'center',
                    verticalAlign: 'top',
                  }}
                >
                  {it.sn}
                </td>
                <td
                  style={{
                    borderRight: '1px solid #000000',
                    padding: '4px 6px',
                    textAlign: 'left',
                    verticalAlign: 'top',
                    whiteSpace: 'pre-line',
                    wordBreak: 'break-word',
                  }}
                >
                  {it.description}
                </td>
                <td
                  style={{
                    borderRight: '1px solid #000000',
                    padding: '4px 4px',
                    textAlign: 'center',
                    verticalAlign: 'top',
                  }}
                >
                  {it.hsnSac}
                </td>
                <td
                  style={{
                    borderRight: '1px solid #000000',
                    padding: '4px 6px',
                    textAlign: 'right',
                    verticalAlign: 'top',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {it.quantity}
                </td>
                <td
                  style={{
                    borderRight: '1px solid #000000',
                    padding: '4px 4px',
                    textAlign: 'center',
                    verticalAlign: 'top',
                  }}
                >
                  {it.unit}
                </td>
                <td
                  style={{
                    borderRight: '1px solid #000000',
                    padding: '4px 6px',
                    textAlign: 'right',
                    verticalAlign: 'top',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {fmt(it.rate)}
                </td>
                <td
                  style={{
                    padding: '4px 6px',
                    textAlign: 'right',
                    verticalAlign: 'top',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {fmt(it.amount)}
                </td>
              </tr>
            ))}

            {/* Blank vertical-lined filler space down to the tax block */}
            {fillerHeightMm > 0 && (
              <tr aria-hidden="true">
                {INVOICE_DOC_COLUMNS.map((col, idx) => (
                  <td
                    key={col.key}
                    style={{
                      borderRight:
                        idx < INVOICE_DOC_COLUMNS.length - 1 ? '1px solid #000000' : 'none',
                      height: `${fillerHeightMm}mm`,
                      padding: 0,
                    }}
                  />
                ))}
              </tr>
            )}

            {/* Section 5: Taxable Subtotal line (Amount column only, right-aligned) */}
            <tr style={{ breakInside: 'avoid' }}>
              <td style={{ borderTop: '1px solid #000000', borderRight: '1px solid #000000', padding: '4px' }} />
              <td style={{ borderTop: '1px solid #000000', borderRight: '1px solid #000000', padding: '4px' }} />
              <td style={{ borderTop: '1px solid #000000', borderRight: '1px solid #000000', padding: '4px' }} />
              <td style={{ borderTop: '1px solid #000000', borderRight: '1px solid #000000', padding: '4px' }} />
              <td style={{ borderTop: '1px solid #000000', borderRight: '1px solid #000000', padding: '4px' }} />
              <td style={{ borderTop: '1px solid #000000', borderRight: '1px solid #000000', padding: '4px' }} />
              <td
                style={{
                  borderTop: '1px solid #000000',
                  padding: '4px 6px',
                  textAlign: 'right',
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {fmt(taxableSubtotal)}
              </td>
            </tr>

            {/* Tax lines (CGST/SGST or IGST per rate) */}
            {taxLines.map((tl, idx) => (
              <tr key={`${tl.label}-${tl.ratePct}-${idx}`} style={{ breakInside: 'avoid' }}>
                <td style={{ borderRight: '1px solid #000000', padding: '2px 4px' }} />
                <td
                  style={{
                    borderRight: '1px solid #000000',
                    padding: '2px 6px',
                    textAlign: 'right',
                  }}
                >
                  {tl.label}
                </td>
                <td style={{ borderRight: '1px solid #000000', padding: '2px 4px' }} />
                <td
                  colSpan={2}
                  style={{
                    borderRight: '1px solid #000000',
                    padding: '2px 4px',
                    textAlign: 'center',
                  }}
                >
                  @
                </td>
                <td
                  style={{
                    borderRight: '1px solid #000000',
                    padding: '2px 6px',
                    textAlign: 'right',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {tl.ratePct}
                </td>
                <td
                  style={{
                    padding: '2px 6px',
                    textAlign: 'right',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {fmt(tl.amount)}
                </td>
              </tr>
            ))}

            {/* Round off (only if non-zero) */}
            {Math.abs(roundOff) >= 0.005 && (
              <tr style={{ breakInside: 'avoid' }}>
                <td style={{ borderRight: '1px solid #000000', padding: '2px 4px' }} />
                <td
                  style={{
                    borderRight: '1px solid #000000',
                    padding: '2px 6px',
                    textAlign: 'right',
                  }}
                >
                  {INVOICE_DOC_LABELS.roundOff}
                </td>
                <td style={{ borderRight: '1px solid #000000', padding: '2px 4px' }} />
                <td style={{ borderRight: '1px solid #000000', padding: '2px 4px' }} />
                <td style={{ borderRight: '1px solid #000000', padding: '2px 4px' }} />
                <td style={{ borderRight: '1px solid #000000', padding: '2px 4px' }} />
                <td
                  style={{
                    padding: '2px 6px',
                    textAlign: 'right',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {fmt(roundOff)}
                </td>
              </tr>
            )}

            {/* GRAND TOTAL bordered row */}
            <tr style={{ breakInside: 'avoid' }}>
              <td
                colSpan={6}
                style={{
                  borderTop: '1px solid #000000',
                  borderBottom: '1px solid #000000',
                  borderRight: '1px solid #000000',
                  padding: '5px 6px',
                  textAlign: 'center',
                  fontWeight: 700,
                  fontSize: `${INVOICE_DOC_FONT.bodyPt}pt`,
                }}
              >
                {INVOICE_DOC_LABELS.grandTotal}
              </td>
              <td
                style={{
                  borderTop: '1px solid #000000',
                  borderBottom: '1px solid #000000',
                  padding: '5px 6px',
                  textAlign: 'right',
                  fontWeight: 700,
                  fontSize: `${INVOICE_DOC_FONT.bodyPt}pt`,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {fmt(grandTotal)}
              </td>
            </tr>
          </tbody>
        </table>

        {/* ── SECTION 6: AMOUNT IN WORDS, BANK DETAILS, TERMS & SIGNATORY ──── */}
        {/* Rupees in words */}
        <div
          style={{
            borderBottom: '1px solid #000000',
            padding: '5px 10px',
            fontSize: `${INVOICE_DOC_FONT.smallPt}pt`,
            fontWeight: 700,
            breakInside: 'avoid',
          }}
        >
          {INVOICE_DOC_LABELS.rupeesInWords}
          {rupeesInWords}
        </div>

        {/* Bank details (omitted if none exist) */}
        {bankDetails.hasBankDetails && (
          <div
            style={{
              borderBottom: '1px solid #000000',
              padding: '5px 10px',
              fontSize: `${INVOICE_DOC_FONT.smallPt}pt`,
              lineHeight: 1.45,
              breakInside: 'avoid',
            }}
          >
            <div style={{ fontWeight: 700 }}>
              {INVOICE_DOC_LABELS.bankDetails}
              {bankDetails.bankName}
            </div>
            <div>
              {INVOICE_DOC_LABELS.acNo}
              {bankDetails.accountNumber}
              {bankDetails.ifscCode ? `, ${INVOICE_DOC_LABELS.ifscPrefix}${bankDetails.ifscCode}` : ''}
            </div>
            {(bankDetails.branch || bankDetails.upiId) && (
              <div>
                {[
                  bankDetails.branch ? `${INVOICE_DOC_LABELS.branchPrefix}${bankDetails.branch}` : '',
                  bankDetails.upiId ? `${INVOICE_DOC_LABELS.upiPrefix}${bankDetails.upiId}` : '',
                ]
                  .filter(Boolean)
                  .join(', ')}
              </div>
            )}
          </div>
        )}

        {/* Last row: Terms & Conditions + Notes (left) | Signatures (right) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1.15fr 0.85fr',
            fontSize: `${INVOICE_DOC_FONT.smallPt}pt`,
            minHeight: '34mm',
            breakInside: 'avoid',
          }}
        >
          <div
            style={{
              borderRight: '1px solid #000000',
              padding: '6px 10px',
              lineHeight: 1.45,
            }}
          >
            <div style={{ fontWeight: 700, textDecoration: 'underline', marginBottom: '3px' }}>
              {INVOICE_DOC_LABELS.termsHeading}
            </div>
            {termsList.map((line, i) => (
              <div key={i}>{line}</div>
            ))}
            {notes && (
              <div style={{ marginTop: termsList.length ? '6px' : '0px', whiteSpace: 'pre-line' }}>
                <span style={{ fontWeight: 700 }}>{INVOICE_DOC_LABELS.notePrefix}</span>
                {notes}
              </div>
            )}
          </div>

          <div
            style={{
              padding: '6px 10px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div>{INVOICE_DOC_LABELS.receiversSignature}</div>
            <div style={{ textAlign: 'right', marginTop: '14mm' }}>
              <div style={{ fontWeight: 700 }}>
                {INVOICE_DOC_LABELS.forPrefix}
                {seller.businessName}
              </div>
              <div style={{ height: '10mm' }} />
              <div style={{ textDecoration: 'underline', fontWeight: 700 }}>
                {INVOICE_DOC_LABELS.authorisedSignatory}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default InvoiceDocument;
