import { Product } from '../entities/product.entity.js';
import { ProductStatus } from '../product-status.enum.js';
import { ProductMapper } from './product.mapper.js';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return Object.assign(new Product(), {
    id: '7b0c2f4e-3c1a-4f7e-9a51-2a1f3d6b8c90',
    sku: 'SKU-1',
    slug: 'product-1',
    name: 'Product 1',
    description: 'A product',
    priceAmount: 1999,
    currency: 'AUD',
    imageUrl: 'https://cdn.example.com/p1.jpg',
    status: ProductStatus.Active,
    createdAt: new Date('2026-01-02T03:04:05.006Z'),
    updatedAt: new Date('2026-02-03T04:05:06.007Z'),
    ...overrides,
  });
}

describe('ProductMapper', () => {
  const mapper = new ProductMapper();

  it('maps every field and formats dates as ISO strings with ms', () => {
    expect(mapper.toDto(makeProduct())).toEqual({
      id: '7b0c2f4e-3c1a-4f7e-9a51-2a1f3d6b8c90',
      sku: 'SKU-1',
      slug: 'product-1',
      name: 'Product 1',
      description: 'A product',
      priceAmount: 1999,
      currency: 'AUD',
      imageUrl: 'https://cdn.example.com/p1.jpg',
      status: 'active',
      createdAt: '2026-01-02T03:04:05.006Z',
      updatedAt: '2026-02-03T04:05:06.007Z',
    });
  });

  it('emits null description and imageUrl as present keys', () => {
    const dto = mapper.toDto(
      makeProduct({ description: null, imageUrl: null }),
    );

    expect(dto).toHaveProperty('description', null);
    expect(dto).toHaveProperty('imageUrl', null);
  });

  it('does not leak columns outside the DTO', () => {
    const product = Object.assign(makeProduct(), { stock: 5 });

    expect(mapper.toDto(product)).not.toHaveProperty('stock');
  });
});
