import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { PRODUCT_FIXTURES } from '../src/database/seeds/products.seed.js';
import type { ProductPageDto } from '../src/modules/products/dto/product-page.dto.js';
import type { ProductDto } from '../src/modules/products/dto/product.dto.js';
import { Product } from '../src/modules/products/entities/product.entity.js';
import {
  PRODUCT_SORTS,
  type ProductSort,
} from '../src/modules/products/product-sort.js';
import { createTestApp } from './support/create-app.js';

const DEFAULT_CACHE_CONTROL =
  'public, max-age=30, s-maxage=60, stale-while-revalidate=30';

const skusWithStatus = (status: string) =>
  PRODUCT_FIXTURES.filter((p) => p.status === status)
    .map((p) => p.sku)
    .sort();
const ACTIVE_SKUS = skusWithStatus('active');
const ARCHIVED_SKUS = skusWithStatus('archived');
const DRAFT_SKUS = skusWithStatus('draft');

// Mirrors the design's sort table; `id` breaks ties in the same direction.
function compare(sort: ProductSort, a: ProductDto, b: ProductDto): number {
  const byId = a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  switch (sort) {
    case 'newest':
      return b.createdAt.localeCompare(a.createdAt) || -byId;
    case 'price_asc':
      return a.priceAmount - b.priceAmount || byId;
    case 'price_desc':
      return b.priceAmount - a.priceAmount || -byId;
  }
}

function collectKeys(value: unknown, keys = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => collectKeys(v, keys));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      keys.add(k);
      collectKeys(v, keys);
    }
  }
  return keys;
}

describe('Products (e2e)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());
  const bodies: unknown[] = [];

  const getPage = async (query: Record<string, string | number>) => {
    const res = await http().get('/v1/products').query(query).expect(200);
    bodies.push(res.body);
    return res.body as ProductPageDto;
  };

  async function findBySku(sku: string): Promise<ProductDto> {
    const status = ARCHIVED_SKUS.includes(sku) ? 'archived' : 'active';
    const page = await getPage({ status, limit: 50 });
    const product = page.items.find((p) => p.sku === sku);
    if (!product) throw new Error(`${sku} not listed`);
    return product;
  }

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('GET /health → 200', async () => {
    await http().get('/health').expect(200, { status: 'ok' });
  });

  describe('GET /v1/products', () => {
    it('defaults to active products, newest first, with Cache-Control', async () => {
      const res = await http().get('/v1/products').expect(200);
      bodies.push(res.body);
      const body = res.body as ProductPageDto;

      expect(res.headers['cache-control']).toBe(DEFAULT_CACHE_CONTROL);
      expect(body).toMatchObject({
        page: 1,
        limit: 20,
        total: ACTIVE_SKUS.length,
      });
      expect(body.items.map((p) => p.sku).sort()).toEqual(ACTIVE_SKUS);
      expect(body.items.every((p) => p.status === 'active')).toBe(true);
      expect(body.items).toEqual(
        [...body.items].sort((a, b) => compare('newest', a, b)),
      );
    });

    it.each(PRODUCT_SORTS)(
      'walks every page for sort=%s without duplicates or gaps',
      async (sort) => {
        const seen: ProductDto[] = [];
        for (let page = 1; ; page++) {
          const body = await getPage({ sort, page, limit: 2 });
          expect(body.total).toBe(ACTIVE_SKUS.length);
          if (body.items.length === 0) break;
          seen.push(...body.items);
        }

        const skus = seen.map((p) => p.sku);
        expect(new Set(skus).size).toBe(skus.length);
        expect([...skus].sort()).toEqual(ACTIVE_SKUS);
        expect(seen).toEqual([...seen].sort((a, b) => compare(sort, a, b)));
      },
    );

    it('returns empty items for a page past the end', async () => {
      const body = await getPage({ page: 99, limit: 50 });
      expect(body).toEqual({
        items: [],
        page: 99,
        limit: 50,
        total: ACTIVE_SKUS.length,
      });
    });

    it('lists only archived products with status=archived', async () => {
      const body = await getPage({ status: 'archived' });
      expect(body.items.map((p) => p.sku).sort()).toEqual(ARCHIVED_SKUS);
      expect(body.total).toBe(ARCHIVED_SKUS.length);
    });

    it.each([
      ['status=draft'],
      ['page=0'],
      ['limit=0'],
      ['limit=51'],
      ['page=abc'],
      ['sort=foo'],
      ['utm_source=x'],
    ])('?%s → 400 without Cache-Control', async (qs) => {
      const res = await http().get(`/v1/products?${qs}`).expect(400);
      expect(res.body).toMatchObject({
        statusCode: 400,
        message: expect.anything(),
      });
      expect(res.headers['cache-control']).toBeUndefined();
    });
  });

  describe('GET /v1/products/:productId', () => {
    it('returns an active product with Cache-Control', async () => {
      const listed = await findBySku(ACTIVE_SKUS[0]);
      const res = await http().get(`/v1/products/${listed.id}`).expect(200);
      bodies.push(res.body);

      expect(res.body).toEqual(listed);
      expect(res.headers['cache-control']).toBe(DEFAULT_CACHE_CONTROL);
    });

    it('returns an archived product', async () => {
      const listed = await findBySku(ARCHIVED_SKUS[0]);
      const res = await http().get(`/v1/products/${listed.id}`).expect(200);
      bodies.push(res.body);

      expect(res.body).toMatchObject({ id: listed.id, status: 'archived' });
    });

    it('emits null description and imageUrl', async () => {
      const nullable = PRODUCT_FIXTURES.find((p) => p.imageUrl === null)!;
      const listed = await findBySku(nullable.sku);
      const res = await http().get(`/v1/products/${listed.id}`).expect(200);

      expect(res.body).toHaveProperty('description', null);
      expect(res.body).toHaveProperty('imageUrl', null);
    });

    it('hides draft products → 404', async () => {
      const draft = await app
        .get(DataSource)
        .getRepository(Product)
        .findOneByOrFail({ sku: DRAFT_SKUS[0] });

      await http().get(`/v1/products/${draft.id}`).expect(404);
    });

    it('random UUID → 404 without Cache-Control', async () => {
      const res = await http().get(`/v1/products/${randomUUID()}`).expect(404);
      expect(res.body).toMatchObject({ statusCode: 404 });
      expect(res.headers['cache-control']).toBeUndefined();
    });

    it('not-a-uuid → 400', async () => {
      await http().get('/v1/products/not-a-uuid').expect(400);
    });
  });

  it('never exposes stock or quantity', () => {
    expect(bodies.length).toBeGreaterThan(0);
    const keys = collectKeys(bodies);
    expect(keys.has('stock')).toBe(false);
    expect(keys.has('quantity')).toBe(false);
  });
});
