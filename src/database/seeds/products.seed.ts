import type { DataSource } from 'typeorm';
import { Product } from '../../modules/products/entities/product.entity.js';
import { ProductStatus } from '../../modules/products/product-status.enum.js';

export type ProductFixture = Pick<
  Product,
  | 'sku'
  | 'slug'
  | 'name'
  | 'description'
  | 'priceAmount'
  | 'currency'
  | 'imageUrl'
  | 'status'
  | 'createdAt'
  | 'updatedAt'
>;

const { Active, Archived, Draft } = ProductStatus;

function fixture(
  n: number,
  status: ProductStatus,
  priceAmount: number,
  createdAt: string,
  extra: Partial<ProductFixture> = {},
): ProductFixture {
  const id = String(n).padStart(3, '0');
  return {
    sku: `SKU-${id}`,
    slug: `product-${id}`,
    name: `Product ${id}`,
    description: `Description of product ${id}`,
    priceAmount,
    currency: 'AUD',
    imageUrl: `https://images.example.com/products/${id}.jpg`,
    status,
    createdAt: new Date(createdAt),
    updatedAt: new Date(createdAt),
    ...extra,
  };
}

// Deliberately includes equal created_at and price_amount values among active products,
// so pagination must rely on the id tie-break to stay stable.
export const PRODUCT_FIXTURES: ProductFixture[] = [
  fixture(1, Active, 1999, '2026-01-01T00:00:00.000Z'),
  fixture(2, Active, 2999, '2026-01-02T00:00:00.000Z'),
  fixture(3, Active, 2999, '2026-01-03T00:00:00.000Z'),
  fixture(4, Active, 2999, '2026-01-03T00:00:00.000Z'),
  fixture(5, Active, 4999, '2026-01-03T00:00:00.000Z'),
  fixture(6, Active, 999, '2026-01-04T00:00:00.000Z', {
    description: null,
    imageUrl: null,
  }),
  fixture(7, Active, 0, '2026-01-05T00:00:00.000Z'),
  fixture(8, Active, 12999, '2026-01-06T00:00:00.123Z'),
  fixture(9, Active, 1999, '2026-01-06T00:00:00.123Z'),
  fixture(10, Archived, 3999, '2025-12-01T00:00:00.000Z'),
  fixture(11, Archived, 1499, '2025-12-02T00:00:00.000Z'),
  fixture(12, Draft, 5999, '2026-01-07T00:00:00.000Z'),
  fixture(13, Draft, 999, '2026-01-08T00:00:00.000Z'),
];

export async function seedProducts(dataSource: DataSource): Promise<number> {
  await dataSource
    .getRepository(Product)
    .upsert(PRODUCT_FIXTURES, { conflictPaths: ['sku'] });
  return PRODUCT_FIXTURES.length;
}
