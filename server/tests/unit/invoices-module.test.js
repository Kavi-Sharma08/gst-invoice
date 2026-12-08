import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import mongoose from 'mongoose';
import {
  escapeRegex,
  createDraftInvoice,
  getInvoiceById,
  getDashboardData,
  issueInvoice,
  updateDraftInvoice,
  deleteDraftInvoice,
  cancelInvoice,
  markInvoicePaid,
  markInvoiceUnpaid,
  duplicateInvoice
} from '../../src/modules/invoices/invoices.service.js';
import {
  allocateNextInvoiceNumber,
  getPreviewNextInvoiceNumber
} from '../../src/modules/invoices/invoice-number.service.js';
import { Invoice } from '../../src/modules/invoices/invoices.model.js';
import { InvoiceCounter } from '../../src/modules/invoices/invoice-counter.model.js';
import { BusinessProfile } from '../../src/modules/business/business.model.js';

describe('Invoices Module Server Rules & Business Logic', () => {
  beforeAll(async () => {
    const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/billgst';
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(uri);
    }
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.disconnect();
    }
  });

  beforeEach(async () => {
    // If mongo is connected in test run, clean test fixtures
    if (mongoose.connection.readyState === 1) {
      await Invoice.deleteMany({ userId: 'test_user_unit' });
      await InvoiceCounter.deleteMany({ userId: 'test_user_unit' });
      await BusinessProfile.deleteMany({ userId: 'test_user_unit' });
    }
  });

  afterEach(async () => {
    if (mongoose.connection.readyState === 1) {
      await Invoice.deleteMany({ userId: 'test_user_unit' });
      await InvoiceCounter.deleteMany({ userId: 'test_user_unit' });
      await BusinessProfile.deleteMany({ userId: 'test_user_unit' });
    }
  });

  describe('q escaping helper', () => {
    it('escapes regex special characters safely against ReDoS', () => {
      const dangerousInputs = [
        '(.*)*',
        'INV[0-9]+',
        'Acme (Corp)',
        'Test+User?^$|{}',
        '\\d+\\w+'
      ];

      for (const input of dangerousInputs) {
        const escaped = escapeRegex(input);
        expect(() => new RegExp(escaped, 'i')).not.toThrow();
        // The escaped regex must match the literal string
        const regex = new RegExp(escaped, 'i');
        expect(regex.test(input)).toBe(true);
      }
    });

    it('handles empty or non-string inputs gracefully', () => {
      expect(escapeRegex('')).toBe('');
      expect(escapeRegex(null)).toBe('');
      expect(escapeRegex(undefined)).toBe('');
    });
  });

  describe('Invoice numbering service', () => {
    it('previews next invoice number without consuming sequence', async () => {
      const userId = `test_user_preview_${Date.now()}`;
      const prefix = 'INV/26-27/';

      // First preview
      const preview1 = await getPreviewNextInvoiceNumber(userId, prefix, 1);
      expect(preview1).toBe('INV/26-27/001');

      // Second preview without allocation should still be 001
      const preview2 = await getPreviewNextInvoiceNumber(userId, prefix, 1);
      expect(preview2).toBe('INV/26-27/001');

      // Now allocate 1
      const allocated1 = await allocateNextInvoiceNumber(userId, prefix, 1);
      expect(allocated1).toBe('INV/26-27/001');

      // Preview should now show 002
      const preview3 = await getPreviewNextInvoiceNumber(userId, prefix, 1);
      expect(preview3).toBe('INV/26-27/002');
    });

    it('guarantees unique consecutive numbers under parallel allocations', async () => {
      const userId = `test_user_parallel_${Date.now()}`;
      const prefix = 'INV/TEST/';

      // Run 10 parallel allocations concurrently
      const promises = Array.from({ length: 10 }, () =>
        allocateNextInvoiceNumber(userId, prefix, 1)
      );
      const allocatedNumbers = await Promise.all(promises);

      // Verify every number is unique
      const uniqueSet = new Set(allocatedNumbers);
      expect(uniqueSet.size).toBe(10);

      // Verify all numbers match expected prefix and 3-digit padding
      for (let i = 1; i <= 10; i++) {
        const expected = `INV/TEST/${String(i).padStart(3, '0')}`;
        expect(allocatedNumbers).toContain(expected);
      }
    });

    it('rejects invoice numbers exceeding the statutory 16-character GST limit', async () => {
      const userId = `test_user_long_${Date.now()}`;
      const longPrefix = 'MYVERYLONGBUSINESSPREFIX/'; // 25 characters

      await expect(
        allocateNextInvoiceNumber(userId, longPrefix, 1)
      ).rejects.toThrow(/16-character limit/);

      await expect(
        getPreviewNextInvoiceNumber(userId, longPrefix, 1)
      ).rejects.toThrow(/16-character limit/);
    });
  });

  describe('Issue rules and validation', () => {
    it('rejects issue when items array is empty (422)', async () => {
      const userId = 'test_user_unit';
      const insertResult = await Invoice.collection.insertOne({
        userId,
        status: 'Draft',
        customer: { name: 'Acme Corp' },
        placeOfSupply: 'Maharashtra',
        items: [],
        netTotal: 100,
        createdAt: new Date(),
        updatedAt: new Date()
      });

      await expect(issueInvoice(userId, insertResult.insertedId.toString())).rejects.toMatchObject({
        statusCode: 422,
        code: 'ISSUE_VALIDATION_FAILED'
      });
    });

    it('rejects issue when netTotal is 0 (422)', async () => {
      const userId = 'test_user_unit';
      const draft = await Invoice.create({
        userId,
        status: 'Draft',
        customer: { name: 'Acme Corp' },
        placeOfSupply: 'Maharashtra',
        items: [{ description: 'Item 1', quantity: 1, rate: 0, gstRate: 0 }],
        netTotal: 0
      });

      await expect(issueInvoice(userId, draft._id.toString())).rejects.toMatchObject({
        statusCode: 422,
        code: 'ISSUE_VALIDATION_FAILED'
      });
    });

    it('rejects issue when customer name or place of supply is missing (422)', async () => {
      const userId = 'test_user_unit';
      const draft = await Invoice.create({
        userId,
        status: 'Draft',
        customer: { name: '' },
        placeOfSupply: '',
        items: [{ description: 'Item 1', quantity: 1, rate: 500, gstRate: 18 }],
        netTotal: 590
      });

      await expect(issueInvoice(userId, draft._id.toString())).rejects.toMatchObject({
        statusCode: 422,
        code: 'ISSUE_VALIDATION_FAILED'
      });
    });

    it('rejects issue when customer has an invalid GSTIN format (422)', async () => {
      const userId = 'test_user_unit';
      const draft = await Invoice.create({
        userId,
        status: 'Draft',
        customer: { name: 'Acme Corp', gstin: 'INVALID_GSTIN_123' },
        placeOfSupply: 'Maharashtra',
        items: [{ description: 'Item 1', quantity: 1, rate: 500, gstRate: 18 }],
        netTotal: 590
      });

      await expect(issueInvoice(userId, draft._id.toString())).rejects.toMatchObject({
        statusCode: 422,
        code: 'ISSUE_VALIDATION_FAILED'
      });
    });
  });

  describe('Read-only enforcement and status transitions', () => {
    it('blocks updating non-draft invoices with 409 Conflict', async () => {
      const userId = 'test_user_unit';
      const issued = await Invoice.create({
        userId,
        invoiceNumber: 'INV/26-27/099',
        status: 'Issued',
        customer: { name: 'Acme Corp' },
        placeOfSupply: 'Maharashtra',
        items: [{ description: 'Item 1', quantity: 1, rate: 500, gstRate: 18 }],
        netTotal: 590
      });

      await expect(
        updateDraftInvoice(userId, issued._id.toString(), { notes: 'Tampered note' })
      ).rejects.toMatchObject({
        statusCode: 409,
        code: 'INVOICE_NOT_DRAFT'
      });
    });

    it('blocks deleting non-draft invoices with 409 Conflict', async () => {
      const userId = 'test_user_unit';
      const issued = await Invoice.create({
        userId,
        invoiceNumber: 'INV/26-27/098',
        status: 'Issued',
        customer: { name: 'Acme Corp' },
        placeOfSupply: 'Maharashtra',
        items: [{ description: 'Item 1', quantity: 1, rate: 500, gstRate: 18 }],
        netTotal: 590
      });

      await expect(
        deleteDraftInvoice(userId, issued._id.toString())
      ).rejects.toMatchObject({
        statusCode: 409,
        code: 'INVOICE_NOT_DRAFT'
      });
    });

    it('blocks cancelling a Paid invoice directly; requires mark unpaid first', async () => {
      const userId = 'test_user_unit';
      const paid = await Invoice.create({
        userId,
        invoiceNumber: 'INV/26-27/097',
        status: 'Paid',
        customer: { name: 'Acme Corp' },
        placeOfSupply: 'Maharashtra',
        items: [{ description: 'Item 1', quantity: 1, rate: 500, gstRate: 18 }],
        netTotal: 590
      });

      // Direct cancel should fail with 409
      await expect(cancelInvoice(userId, paid._id.toString())).rejects.toMatchObject({
        statusCode: 409
      });

      // Mark unpaid should succeed
      const unpaid = await markInvoiceUnpaid(userId, paid._id.toString());
      expect(unpaid.status).toBe('Issued');

      // Now cancel should succeed
      const cancelled = await cancelInvoice(userId, paid._id.toString());
      expect(cancelled.status).toBe('Cancelled');
    });

    it('enforces ownership checks on all operations', async () => {
      const ownerId = 'test_user_owner';
      const intruderId = 'test_user_intruder';

      const draft = await Invoice.create({
        userId: ownerId,
        status: 'Draft',
        customer: { name: 'Acme Corp' },
        placeOfSupply: 'Maharashtra',
        items: [{ description: 'Item 1', quantity: 1, rate: 500, gstRate: 18 }],
        netTotal: 590
      });

      // Intruder attempting to update owner's invoice
      await expect(
        updateDraftInvoice(intruderId, draft._id.toString(), { notes: 'Hacked' })
      ).rejects.toMatchObject({
        statusCode: 404,
        code: 'INVOICE_NOT_FOUND'
      });

      // Intruder attempting to issue owner's invoice
      await expect(
        issueInvoice(intruderId, draft._id.toString())
      ).rejects.toMatchObject({
        statusCode: 404,
        code: 'INVOICE_NOT_FOUND'
      });

      // Intruder attempting to delete owner's invoice
      await expect(
        deleteDraftInvoice(intruderId, draft._id.toString())
      ).rejects.toMatchObject({
        statusCode: 404,
        code: 'INVOICE_NOT_FOUND'
      });

      // Clean up
      await Invoice.deleteOne({ _id: draft._id });
    });
  });

  describe('Part 2 additive fields, defaults, snapshots, and duplication', () => {
    it('allows editing shipTo, transport, reverseCharge, and item unit on Draft, and blocks on Issued (409)', async () => {
      const userId = 'test_user_unit';
      const draft = await createDraftInvoice(userId, {
        customer: { name: 'VR AUTOTECH INDIA', state: 'Delhi' },
        placeOfSupply: 'Delhi',
        items: [{ description: 'Front brake cable', quantity: 10, rate: 40, gstRate: 18 }]
      });

      expect(draft.reverseCharge).toBe('N');
      expect(draft.items[0].unit).toBe('');

      const updated = await updateDraftInvoice(userId, draft.id, {
        reverseCharge: 'Y',
        shipTo: {
          name: 'VR Branch',
          address: 'Plot 5, Okhla',
          gstin: '07DKNPR0507R1ZG',
          state: 'Delhi'
        },
        transport: {
          transport: 'SELF',
          vehicleNo: 'DL01AB1234',
          station: 'DELHI',
          ewayBillNo: 'EWB-1',
          grrNo: 'GR-1'
        },
        items: [{ description: 'Front brake cable', quantity: 10, unit: 'Pcs', rate: 40, gstRate: 18 }]
      });

      expect(updated.reverseCharge).toBe('Y');
      expect(updated.shipTo.name).toBe('VR Branch');
      expect(updated.transport.station).toBe('DELHI');
      expect(updated.items[0].unit).toBe('Pcs');

      const issued = await issueInvoice(userId, draft.id);
      await expect(
        updateDraftInvoice(userId, issued.id, { reverseCharge: 'N' })
      ).rejects.toMatchObject({ statusCode: 409, code: 'INVOICE_NOT_DRAFT' });
    });

    it('snapshots seller, bank details, and default terms at issue time so Settings changes do not mutate issued invoices', async () => {
      const userId = 'test_user_unit';
      await BusinessProfile.create({
        userId,
        businessName: 'RANJIT AUTO CABLES',
        gstin: '07BCFPS3462J1ZA',
        address: 'F-3/475, New Delhi-110086',
        state: 'Delhi',
        phone: '9212394717',
        bankDetails: {
          bankName: 'IndusInd Bank',
          accountNumber: '201001283052',
          ifscCode: 'INDB0000145',
          branch: 'Sultanpuri',
          upiId: 'ranjit@indus'
        },
        invoiceSettings: {
          invoicePrefix: 'INV/',
          startingNumber: 1,
          defaultTerms: '1. Goods once sold will not be taken back'
        }
      });

      const draft = await createDraftInvoice(userId, {
        customer: { name: 'VR AUTOTECH INDIA', state: 'Delhi' },
        placeOfSupply: 'Delhi',
        items: [{ description: 'Cable', quantity: 1, unit: 'Pcs', rate: 100, gstRate: 18 }]
      });

      // Change settings BEFORE issuing to verify issue-time snapshot picks up latest settings
      await BusinessProfile.findOneAndUpdate(
        { userId },
        { $set: { phone: '9999999999', 'bankDetails.bankName': 'HDFC Bank' } }
      );

      const issued = await issueInvoice(userId, draft.id);
      expect(issued.business.phone).toBe('9999999999');
      expect(issued.bankDetails.bankName).toBe('IndusInd Bank'); // draft had IndusInd from creation

      // Change settings AFTER issuing and verify issued invoice remains unchanged
      await BusinessProfile.findOneAndUpdate(
        { userId },
        { $set: { businessName: 'CHANGED NAME', phone: '1111111111' } }
      );

      const fetched = await getInvoiceById(userId, issued.id);
      expect(fetched.business.businessName).toBe('RANJIT AUTO CABLES');
      expect(fetched.business.phone).toBe('9999999999');
      expect(fetched.terms).toBe('1. Goods once sold will not be taken back');
    });

    it('handles legacy invoices missing shipTo, transport, reverseCharge, and item.unit', async () => {
      const userId = 'test_user_unit';
      const rawInsert = await Invoice.collection.insertOne({
        userId,
        invoiceNumber: 'OLD/001',
        status: 'Issued',
        customer: { name: 'Legacy Buyer' },
        placeOfSupply: 'Delhi',
        items: [{ description: 'Legacy Item', quantity: 2, rate: 100, gstRate: 18 }],
        netTotal: 236
      });

      const fetched = await getInvoiceById(userId, rawInsert.insertedId.toString());
      expect(fetched.reverseCharge).toBe('N');
      expect(fetched.shipTo).toBeDefined();
      expect(fetched.transport).toBeDefined();
      expect(fetched.items[0].unit).toBe('');
    });

    it('creates a draft invoice using item name without description or unit', async () => {
      const userId = 'test_user_name_only';
      const draft = await createDraftInvoice(userId, {
        customer: { name: 'VR AUTOTECH INDIA', state: 'Delhi' },
        placeOfSupply: 'Delhi',
        items: [{ name: 'Cloud Consulting', hsnSac: '9983', quantity: 2, rate: 1500, gstRate: 18 }]
      });

      expect(draft.items[0].name).toBe('Cloud Consulting');
      expect(draft.items[0].unit).toBe('');
      expect(draft.taxableAmount).toBe(3000);
    });

    it('duplicateInvoice copies shipTo, transport, reverseCharge, and item units into a new Draft', async () => {
      const userId = 'test_user_unit';
      const draft = await createDraftInvoice(userId, {
        customer: { name: 'VR AUTOTECH INDIA', state: 'Delhi' },
        placeOfSupply: 'Delhi',
        reverseCharge: 'Y',
        shipTo: { name: 'Depot 2', address: 'Noida', gstin: '', state: 'Uttar Pradesh' },
        transport: { transport: 'SELF', vehicleNo: 'DL01', station: 'DELHI', ewayBillNo: 'E1', grrNo: 'G1' },
        items: [{ description: 'Cable', quantity: 2, unit: 'Box', rate: 100, gstRate: 18 }]
      });

      const dup = await duplicateInvoice(userId, draft.id);
      expect(dup.status).toBe('Draft');
      expect(dup.invoiceNumber).toBe('');
      expect(dup.reverseCharge).toBe('Y');
      expect(dup.shipTo.name).toBe('Depot 2');
      expect(dup.transport.transport).toBe('SELF');
      expect(dup.items[0].unit).toBe('Box');
    });
  });

  describe('Dashboard aggregation API (getDashboardData)', () => {
    it('computes all 4 ranges accurately, excludes Cancelled invoices, and isolates by userId', async () => {
      const userA = 'test_user_dash_a';
      const userB = 'test_user_dash_b';
      const fixedNow = new Date('2026-12-08T12:00:00Z');

      await Invoice.deleteMany({ userId: { $in: [userA, userB] } });
      await Invoice.create([
        // Current month (Dec 2026) - Issued
        {
          userId: userA,
          invoiceNumber: 'D/001',
          invoiceDate: '2026-12-05',
          status: 'Issued',
          taxType: 'INTRA',
          taxableAmount: 1000,
          cgst: 90,
          sgst: 90,
          igst: 0,
          totalTax: 180,
          grandTotal: 1180,
          netTotal: 1180,
          items: [{ description: 'A', quantity: 1, rate: 1000, gstRate: 18 }]
        },
        // Previous month (Nov 2026) - Paid
        {
          userId: userA,
          invoiceNumber: 'D/002',
          invoiceDate: '2026-11-10',
          status: 'Paid',
          taxType: 'INTER',
          taxableAmount: 500,
          cgst: 0,
          sgst: 0,
          igst: 90,
          totalTax: 90,
          grandTotal: 590,
          netTotal: 590,
          items: [{ description: 'B', quantity: 1, rate: 500, gstRate: 18 }]
        },
        // Cancelled in Dec 2026 (must be excluded from revenue & tax)
        {
          userId: userA,
          invoiceNumber: 'D/003',
          invoiceDate: '2026-12-06',
          status: 'Cancelled',
          taxType: 'INTRA',
          taxableAmount: 9999,
          cgst: 900,
          sgst: 900,
          totalTax: 1800,
          grandTotal: 11799,
          netTotal: 11799,
          items: [{ description: 'C', quantity: 1, rate: 9999, gstRate: 18 }]
        },
        // Earlier in FY 2026-27 (May 2026 - outside last 6 months from Dec, inside current FY)
        {
          userId: userA,
          invoiceNumber: 'D/004',
          invoiceDate: '2026-05-15',
          status: 'Paid',
          taxType: 'INTRA',
          taxableAmount: 2000,
          cgst: 180,
          sgst: 180,
          totalTax: 360,
          grandTotal: 2360,
          netTotal: 2360,
          items: [{ description: 'D', quantity: 1, rate: 2000, gstRate: 18 }]
        },
        // Prior FY (Jan 2026 - only in all-time)
        {
          userId: userA,
          invoiceNumber: 'D/005',
          invoiceDate: '2026-01-20',
          status: 'Paid',
          taxType: 'INTRA',
          taxableAmount: 3000,
          cgst: 270,
          sgst: 270,
          totalTax: 540,
          grandTotal: 3540,
          netTotal: 3540,
          items: [{ description: 'E', quantity: 1, rate: 3000, gstRate: 18 }]
        },
        // Other user's invoice (must never leak into userA)
        {
          userId: userB,
          invoiceNumber: 'B/001',
          invoiceDate: '2026-12-05',
          status: 'Issued',
          taxType: 'INTRA',
          taxableAmount: 50000,
          totalTax: 9000,
          grandTotal: 59000,
          netTotal: 59000,
          items: [{ description: 'Other', quantity: 1, rate: 50000, gstRate: 18 }]
        }
      ]);

      const thisMonth = await getDashboardData(userA, { range: 'this-month' }, fixedNow);
      expect(thisMonth.kpis.taxableTurnover).toBe(1000);
      expect(thisMonth.kpis.gstTotal).toBe(180);
      expect(thisMonth.kpis.dueAmount).toBe(1180);
      expect(thisMonth.kpis.issuedUnpaidCount).toBe(1);
      expect(thisMonth.kpis.trend).toMatchObject({ pct: '100.0', isPositive: true, label: 'vs last month' });
      expect(thisMonth.chart.monthLabels).toEqual(['Dec']);

      const last6 = await getDashboardData(userA, { range: 'last-6-months' }, fixedNow);
      expect(last6.kpis.taxableTurnover).toBe(1500);
      expect(last6.kpis.gstTotal).toBe(270);
      expect(last6.chart.monthLabels).toHaveLength(6);

      const fy = await getDashboardData(userA, { range: 'current-fy' }, fixedNow);
      expect(fy.periodLabel).toBe('FY 2026-27');
      expect(fy.kpis.taxableTurnover).toBe(3500); // May + Nov + Dec
      expect(fy.chart.monthLabels).toHaveLength(12);

      const allTime = await getDashboardData(userA, { range: 'all-time' }, fixedNow);
      expect(allTime.kpis.taxableTurnover).toBe(6500); // Jan + May + Nov + Dec

      const emptyUser = await getDashboardData('test_user_empty', { range: 'this-month' }, fixedNow);
      expect(emptyUser.kpis.taxableTurnover).toBe(0);
      expect(emptyUser.kpis.gstTotal).toBe(0);
      expect(emptyUser.recentInvoices).toEqual([]);

      await Invoice.deleteMany({ userId: { $in: [userA, userB] } });
    });
  });
});
