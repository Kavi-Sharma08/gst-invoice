import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const rootDir = path.resolve(import.meta.dirname, '../..');
const tmpBundle = path.join(rootDir, 'client/tests/.acceptance-bundle.mjs');

await build({
  entryPoints: [
    path.join(rootDir, 'client/src/components/invoice/document/InvoiceDocument.jsx'),
  ],
  bundle: true,
  format: 'esm',
  platform: 'node',
  jsx: 'automatic',
  outfile: tmpBundle,
  external: ['react', 'react-dom', 'react-dom/server', 'jspdf', 'jspdf-autotable'],
});

const tmpPdfBundle = path.join(rootDir, 'client/tests/.acceptance-pdf-bundle.mjs');
await build({
  entryPoints: [
    path.join(rootDir, 'client/src/pdf/generateInvoicePDF.js'),
  ],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: tmpPdfBundle,
  external: ['jspdf', 'jspdf-autotable'],
});

const tmpSpecBundle = path.join(rootDir, 'client/tests/.acceptance-spec-bundle.mjs');
await build({
  entryPoints: [
    path.join(rootDir, 'client/src/components/invoice/document/invoiceDocumentSpec.js'),
  ],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: tmpSpecBundle,
});

try {
  const React = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { InvoiceDocument } = await import(pathToFileURL(tmpBundle).href);
  const { generateInvoicePDF } = await import(pathToFileURL(tmpPdfBundle).href);
  const { getInvoicePdfFilename } = await import(pathToFileURL(tmpSpecBundle).href);

  const fixture = {
    status: 'Issued',
    invoiceNumber: '11/2026',
    invoiceDate: '2026-11-19',
    placeOfSupply: 'DELHI',
    taxType: 'INTRA',
    reverseCharge: 'N',
    transport: {
      transport: 'SELF',
      vehicleNo: '',
      station: 'DELHI',
      ewayBillNo: '',
      grrNo: '',
    },
    business: {
      businessName: 'RANJIT AUTO CABLES',
      gstin: '07BCFPS3462J1ZA',
      address: 'F-3/475, Mandir wali gali, Sultanpuri, New delhi-110086',
      phone: '9212394717',
    },
    customer: {
      name: 'VR AUTOTECH INDIA',
      address: 'SHOP NO-2, GROUND FLOOR, KH.NO-24/11/1, G-87/B-1, NEW DELHI, 110041',
      gstin: '07DKNPR0507R1ZG',
      state: 'Delhi',
    },
    shipTo: {},
    items: [
      {
        description: 'Front brake cable',
        hsnSac: '8714',
        quantity: 600,
        unit: 'Pcs',
        rate: 40,
        gstRate: 18,
        taxableAmount: 24000,
        cgstAmount: 2160,
        sgstAmount: 2160,
      },
      {
        description: 'Hand break wire 16"',
        hsnSac: '8714',
        quantity: 100,
        unit: 'Pcs',
        rate: 17,
        gstRate: 18,
        taxableAmount: 1700,
        cgstAmount: 153,
        sgstAmount: 153,
      },
    ],
    taxableAmount: 25700,
    cgst: 2313,
    sgst: 2313,
    igst: 0,
    roundOff: 0,
    grandTotal: 30326,
    netTotal: 30326,
    bankDetails: {
      bankName: 'IndusInd Bank',
      accountNumber: '201001283052',
      ifscCode: 'INDB0000145',
    },
    terms:
      '1. Goods once sold will not be taken back\n' +
      '2. Interest @18% p.a will be charged if the payment is not made within the stipulated time.\n' +
      '3. Subject to Delhi Jurisdiction only.',
  };

  // 1. Filename check
  assert.equal(getInvoicePdfFilename('11/2026'), 'Invoice-11-2026.pdf');
  assert.equal(getInvoicePdfFilename(''), 'Invoice-Draft.pdf');

  // 2. HTML print view check (Intra-state)
  const html = renderToStaticMarkup(React.createElement(InvoiceDocument, { invoice: fixture }));
  const expectedStrings = [
    'GSTIN :- 07BCFPS3462J1ZA',
    'TAX INVOICE',
    'RANJIT AUTO CABLES',
    'F-3/475, Mandir wali gali, Sultanpuri, New delhi-110086',
    'Mob No.:- 9212394717',
    'Invoice No :-',
    '11/2026',
    'Dated :- 19-11-26',
    'Place of Supply :- DELHI',
    'Reverse charge :- N',
    'GR/RR No. :- ',
    'Transport :- SELF',
    'Vehicle No :- ',
    'Station :- DELHI',
    'E-Way Bill No :- ',
    'Billed to:-',
    'Shipped to:-',
    'VR AUTOTECH INDIA',
    'SHOP NO-2, GROUND FLOOR, KH.NO-24/11/1, G-87/B-1, NEW DELHI, 110041',
    'GSTIN /UIN :- 07DKNPR0507R1ZG',
    'Front brake cable',
    'Hand break wire 16',
    '8714',
    '600',
    'Pcs',
    '24,000',
    '1,700',
    '25,700',
    'Add :- CGST',
    'Add :- SGST',
    '9.00%',
    '2,313',
    'GRAND TOTAL',
    '30,326',
    'RUPEES IN WORDS:- THIRTY THOUSAND THREE HUNDRED TWENTY SIX ONLY',
    'BANK DETAILS :- IndusInd Bank',
    'A/C NO :- 201001283052, RTGS/NEFT:- INDB0000145',
    'Terms &amp; Condition',
    '1. Goods once sold will not be taken back',
    '2. Interest @18% p.a will be charged if the payment is not made within the stipulated time.',
    '3. Subject to Delhi Jurisdiction only.',
    'Authorised Signatory',
  ];
  for (const s of expectedStrings) {
    assert.ok(html.includes(s), `HTML missing expected string: ${s}`);
  }
  assert.ok(!html.includes('Add :- IGST'), 'Intra-state HTML should not include IGST');
  assert.ok(!html.includes('Round off'), 'Zero round-off should not render Round off row');

  // 3. PDF check (Intra-state)
  const pdfBuf = Buffer.from(generateInvoicePDF(fixture, { action: 'arraybuffer' }));
  const pdfText = pdfBuf.toString('latin1');
  assert.ok(pdfBuf.subarray(0, 5).toString('ascii') === '%PDF-', 'Valid PDF header');
  for (const s of [
    'RANJIT AUTO CABLES',
    '07BCFPS3462J1ZA',
    '11/2026',
    '19-11-26',
    'VR AUTOTECH INDIA',
    '24,000',
    '1,700',
    '25,700',
    '2,313',
    '30,326',
    'THIRTY THOUSAND THREE HUNDRED TWENTY SIX ONLY',
    'IndusInd Bank',
    '201001283052',
    'INDB0000145',
  ]) {
    assert.ok(pdfText.includes(s), `PDF missing expected string: ${s}`);
  }

  // 4. Inter-state variant (IGST)
  const interFixture = {
    ...fixture,
    taxType: 'INTER',
    placeOfSupply: 'HARYANA',
    cgst: 0,
    sgst: 0,
    igst: 4626,
  };
  const interHtml = renderToStaticMarkup(React.createElement(InvoiceDocument, { invoice: interFixture }));
  assert.ok(interHtml.includes('Add :- IGST'), 'Inter-state HTML should show Add :- IGST');
  assert.ok(interHtml.includes('18.00%'), 'Inter-state HTML should show 18.00%');
  assert.ok(interHtml.includes('4,626'), 'Inter-state HTML should show 4,626');
  assert.ok(!interHtml.includes('Add :- CGST'), 'Inter-state HTML should not show CGST');

  const interPdfText = Buffer.from(
    generateInvoicePDF(interFixture, { action: 'arraybuffer' })
  ).toString('latin1');
  assert.ok(interPdfText.includes('Add :- IGST'), 'Inter-state PDF should show Add :- IGST');
  assert.ok(interPdfText.includes('4,626'), 'Inter-state PDF should show 4,626');

  // 5. 20-item multi-page invoice check
  const manyItems = Array.from({ length: 20 }, (_, i) => ({
    description: `Auto Cable Assembly Item #${i + 1} Heavy Duty`,
    hsnSac: '8714',
    quantity: 10 + i,
    unit: 'Pcs',
    rate: 100,
    gstRate: 18,
    taxableAmount: (10 + i) * 100,
    cgstAmount: (10 + i) * 9,
    sgstAmount: (10 + i) * 9,
  }));
  const multiFixture = {
    ...fixture,
    items: manyItems,
    taxableAmount: undefined,
    cgst: undefined,
    sgst: undefined,
    grandTotal: undefined,
    netTotal: undefined,
  };
  const multiPdfText = Buffer.from(
    generateInvoicePDF(multiFixture, { action: 'arraybuffer' })
  ).toString('latin1');
  const pageMatches = multiPdfText.match(/\/Type \/Page\b/g) || [];
  assert.ok(pageMatches.length >= 2, `Expected >= 2 PDF pages for 20-item invoice, got ${pageMatches.length}`);
  const headerMatches = multiPdfText.match(/Description of Goods/g) || [];
  assert.ok(
    headerMatches.length >= 2,
    `Expected repeated table header on continuation page, found ${headerMatches.length}`
  );
  const grandTotalMatches = multiPdfText.match(/GRAND TOTAL/g) || [];
  assert.equal(grandTotalMatches.length, 1, 'GRAND TOTAL should appear once on the last page');

  console.log('✓ Acceptance test passed: HTML & PDF match fixture, inter-state IGST, and 20-item multi-page layout');
} finally {
  for (const f of [tmpBundle, tmpPdfBundle, tmpSpecBundle]) {
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
}
