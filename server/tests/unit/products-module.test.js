import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { Product } from '../../src/modules/products/products.model.js';
import { listProducts, createProduct } from '../../src/modules/products/products.service.js';

describe('Products Module — Search, Pagination, and User Isolation', () => {
  beforeAll(async () => {
    const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/billgst';
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(uri);
    }
  });

  afterAll(async () => {
    await Product.deleteMany({ userId: /test_user_prod_/ });
    if (mongoose.connection.readyState === 1) {
      await mongoose.disconnect();
    }
  });

  beforeEach(async () => {
    await Product.deleteMany({ userId: /test_user_prod_/ });
  });

  it('searches by name, hsnSac, or description safely (escaping regex chars) and isolates by userId', async () => {
    const userA = 'test_user_prod_a';
    const userB = 'test_user_prod_b';

    await createProduct(userA, {
      name: 'Front Brake Cable (16")',
      hsnSac: '8714',
      rate: 40,
      gstRate: 18,
      unit: 'Pcs',
      description: 'Heavy duty wire',
    });
    await createProduct(userA, {
      name: 'Clutch Plate',
      hsnSac: '8708',
      rate: 250,
      gstRate: 28,
      unit: 'Set',
    });
    await createProduct(userB, {
      name: 'Front Brake Cable Secret',
      hsnSac: '8714',
      rate: 999,
      gstRate: 18,
      unit: 'Pcs',
    });

    const byName = await listProducts(userA, { search: 'Brake', limit: 20 });
    expect(byName.products).toHaveLength(1);
    expect(byName.products[0].name).toBe('Front Brake Cable (16")');
    expect(byName.total).toBe(1);

    // Special regex characters must not crash
    const withParens = await listProducts(userA, { search: '(16")', limit: 20 });
    expect(withParens.products).toHaveLength(1);

    // Search by HSN/SAC
    const byHsn = await listProducts(userA, { search: '8708', limit: 20 });
    expect(byHsn.products).toHaveLength(1);
    expect(byHsn.products[0].name).toBe('Clutch Plate');

    // User B's products never appear for User A
    const allA = await listProducts(userA, { search: '', limit: 20 });
    expect(allA.products.every((p) => p.userId === userA)).toBe(true);
  });

  it('caps large catalogs by limit and returns total count', async () => {
    const userA = 'test_user_prod_bulk';
    const docs = Array.from({ length: 25 }, (_, i) => ({
      userId: userA,
      name: `Bulk Item ${i + 1}`,
      rate: 100 + i,
      gstRate: 18,
      unit: 'Nos',
    }));
    await Product.insertMany(docs);

    const page1 = await listProducts(userA, { page: 1, limit: 20 });
    expect(page1.products).toHaveLength(20);
    expect(page1.total).toBe(25);
  });

  it('creates products without a unit and loads legacy products with unit intact', async () => {
    const userId = 'test_user_prod_unit';
    const created = await createProduct(userId, {
      name: 'Retainer Service',
      type: 'Service',
      hsnSac: '998314',
      rate: 2500,
      gstRate: 18,
    });
    expect(created.unit).toBe('');

    await Product.create({
      userId,
      name: 'Legacy Good',
      type: 'Product',
      rate: 100,
      gstRate: 12,
      unit: 'Pcs',
    });

    const list = await listProducts(userId, { limit: 10 });
    expect(list.products).toHaveLength(2);
    expect(list.products.some((p) => p.name === 'Legacy Good')).toBe(true);
  });
});
