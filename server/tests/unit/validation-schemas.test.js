import { describe, it, expect, vi } from 'vitest';
import { invoiceCreateSchema } from '../../src/modules/invoices/invoices.schema.js';
import { calculateInvoiceTotal } from '../../src/modules/invoices/invoice-calculation.service.js';
import { validate } from '../../src/middleware/validate.js';

describe('Validation Schemas & Security Protection', () => {
  describe('invoice creation schema', () => {
    it('accepts valid invoice payload', () => {
      const valid = {
        invoiceDate: '2026-10-27',
        customer: { name: 'Acme Corp', gstin: '27ABCDE1234F1Z5' },
        items: [
          {
            description: 'Consulting Services',
            quantity: 1,
            rate: 5000,
            gstRate: 18
          }
        ]
      };
      const result = invoiceCreateSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it('rejects invoice with no items or negative rate', () => {
      const invalidNoItems = {
        invoiceDate: '2026-10-27',
        items: []
      };
      expect(invoiceCreateSchema.safeParse(invalidNoItems).success).toBe(false);

      const invalidNegativeRate = {
        invoiceDate: '2026-10-27',
        items: [{ description: 'Test', quantity: 1, rate: -100, gstRate: 18 }]
      };
      expect(invoiceCreateSchema.safeParse(invalidNegativeRate).success).toBe(false);
    });

    it('applies defaults for reverseCharge, shipTo, transport, and item unit, and strips unknown fields', () => {
      const payload = {
        invoiceDate: '2026-10-27',
        unknownField: 'should-be-stripped',
        items: [{ description: 'Front brake cable', quantity: 10, rate: 40, gstRate: 18 }]
      };
      const parsed = invoiceCreateSchema.parse(payload);
      expect(parsed.reverseCharge).toBe('N');
      expect(parsed.shipTo).toEqual({});
      expect(parsed.transport).toEqual({});
      expect(parsed.items[0].unit).toBe('');
      expect(parsed).not.toHaveProperty('unknownField');
    });

    it('accepts name without description and requires at least one of name or description', () => {
      const parsed = invoiceCreateSchema.parse({
        invoiceDate: '2026-10-27',
        items: [{ name: 'Web Development', quantity: 1, rate: 5000, gstRate: 18 }]
      });
      expect(parsed.items[0].name).toBe('Web Development');
      expect(parsed.items[0].unit).toBe('');

      expect(() =>
        invoiceCreateSchema.parse({
          invoiceDate: '2026-10-27',
          items: [{ quantity: 1, rate: 5000, gstRate: 18 }]
        })
      ).toThrow();
    });

    it('validates shipTo, transport, reverseCharge enum, and max lengths (100 short, 300 address)', () => {
      const valid = {
        invoiceDate: '2026-10-27',
        reverseCharge: 'Y',
        shipTo: {
          name: 'VR AUTOTECH INDIA',
          address: 'SHOP NO-2, NEW DELHI, 110041',
          gstin: '07DKNPR0507R1ZG',
          state: 'Delhi'
        },
        transport: {
          transport: 'SELF',
          vehicleNo: 'DL01AB1234',
          station: 'DELHI',
          ewayBillNo: '123456789012',
          grrNo: 'GR-99'
        },
        items: [{ description: 'Brake cable', quantity: 5, unit: 'Pcs', rate: 40, gstRate: 18 }]
      };
      expect(invoiceCreateSchema.safeParse(valid).success).toBe(true);

      // Invalid reverseCharge
      expect(
        invoiceCreateSchema.safeParse({ ...valid, reverseCharge: 'INVALID' }).success
      ).toBe(false);

      // Short field > 100 chars
      expect(
        invoiceCreateSchema.safeParse({
          ...valid,
          transport: { ...valid.transport, transport: 'a'.repeat(101) }
        }).success
      ).toBe(false);

      // Address > 300 chars
      expect(
        invoiceCreateSchema.safeParse({
          ...valid,
          shipTo: { ...valid.shipTo, address: 'a'.repeat(301) }
        }).success
      ).toBe(false);
    });
  });

  describe('authoritative calculation tamper protection', () => {
    it('authoritative calculateInvoiceTotal recalculates totals independently of client claims', () => {
      // Client tampered input: claims grandTotal is 100 when it should be 1180
      const tamperedItems = [
        {
          description: 'High Value Product',
          quantity: 1,
          rate: 1000,
          discount: 0,
          gstRate: 18,
          taxableAmount: 10, // tampered
          totalTax: 5,       // tampered
          totalAmount: 15    // tampered
        }
      ];

      const verified = calculateInvoiceTotal(tamperedItems, 'INTRA');
      // Server overrides tampered numbers:
      expect(verified.taxableAmount).toBe(1000);
      expect(verified.cgst).toBe(90);
      expect(verified.sgst).toBe(90);
      expect(verified.totalTax).toBe(180);
      expect(verified.grandTotal).toBe(1180);
      expect(verified.netTotal).toBe(1180);
    });
  });

  describe('validate middleware (Zod v4 issues compatibility)', () => {
    it('passes structured 400 AppError with fields instead of throwing on result.error.errors', () => {
      const middleware = validate(invoiceCreateSchema, 'body');
      const req = { body: { items: [] } };
      const res = {};
      const next = vi.fn();

      middleware(req, res, next);
      expect(next).toHaveBeenCalledTimes(1);
      const err = next.mock.calls[0][0];
      expect(err).toBeDefined();
      expect(err.statusCode).toBe(400);
      expect(err.code).toBe('VALIDATION_ERROR');
      expect(err.isOperational).toBe(true);
      expect(err.fields).toHaveProperty('items');
    });
  });
});
