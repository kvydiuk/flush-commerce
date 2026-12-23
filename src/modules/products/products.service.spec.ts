import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { In } from 'typeorm';
import { ListProductsQueryDto } from './dto/list-products.query.dto.js';
import { Product } from './entities/product.entity.js';
import { ProductMapper } from './mappers/product.mapper.js';
import { ProductStatus } from './product-status.enum.js';
import { ProductsService } from './products.service.js';

function makeProduct(id: string, status = ProductStatus.Active): Product {
  return Object.assign(new Product(), {
    id,
    sku: `SKU-${id}`,
    slug: `slug-${id}`,
    name: `Product ${id}`,
    description: null,
    priceAmount: 100,
    currency: 'AUD',
    imageUrl: null,
    status,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  });
}

function query(overrides: Partial<ListProductsQueryDto> = {}) {
  return Object.assign(new ListProductsQueryDto(), overrides);
}

describe('ProductsService', () => {
  let service: ProductsService;
  let qb: Record<
    'where' | 'orderBy' | 'addOrderBy' | 'skip' | 'take' | 'getManyAndCount',
    ReturnType<typeof vi.fn>
  >;
  let repo: {
    createQueryBuilder: ReturnType<typeof vi.fn>;
    findOneBy: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    qb = {
      where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      addOrderBy: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      take: vi.fn().mockReturnThis(),
      getManyAndCount: vi.fn().mockResolvedValue([[], 0]),
    };
    repo = {
      createQueryBuilder: vi.fn().mockReturnValue(qb),
      findOneBy: vi.fn(),
    };

    const module = await Test.createTestingModule({
      providers: [
        ProductsService,
        ProductMapper,
        { provide: getRepositoryToken(Product), useValue: repo },
      ],
    }).compile();

    service = module.get(ProductsService);
  });

  describe('list', () => {
    it('filters by status and derives skip/take from page/limit', async () => {
      await service.list(
        query({ status: ProductStatus.Archived, page: 3, limit: 10 }),
      );

      expect(qb.where).toHaveBeenCalledWith('p.status = :status', {
        status: 'archived',
      });
      expect(qb.skip).toHaveBeenCalledWith(20);
      expect(qb.take).toHaveBeenCalledWith(10);
    });

    it.each([
      ['newest', 'p.createdAt', 'DESC'],
      ['price_asc', 'p.priceAmount', 'ASC'],
      ['price_desc', 'p.priceAmount', 'DESC'],
    ] as const)(
      'orders %s by %s %s with an id tie-break',
      async (sort, column, direction) => {
        await service.list(query({ sort }));

        expect(qb.orderBy).toHaveBeenCalledWith(column, direction);
        expect(qb.addOrderBy).toHaveBeenCalledWith('p.id', direction);
      },
    );

    it('returns mapped items with page, limit and total', async () => {
      qb.getManyAndCount.mockResolvedValue([[makeProduct('a')], 41]);

      const result = await service.list(query({ page: 2, limit: 20 }));

      expect(result).toMatchObject({ page: 2, limit: 20, total: 41 });
      expect(result.items).toHaveLength(1);
      expect(result.items[0]).toMatchObject({
        id: 'a',
        createdAt: '2026-01-01T00:00:00.000Z',
      });
    });
  });

  describe('get', () => {
    it('only looks up active or archived products', async () => {
      repo.findOneBy.mockResolvedValue(makeProduct('a'));

      await service.get('a');

      expect(repo.findOneBy).toHaveBeenCalledWith({
        id: 'a',
        status: In([ProductStatus.Active, ProductStatus.Archived]),
      });
    });

    it('returns the mapped product', async () => {
      repo.findOneBy.mockResolvedValue(
        makeProduct('a', ProductStatus.Archived),
      );

      await expect(service.get('a')).resolves.toMatchObject({
        id: 'a',
        status: 'archived',
      });
    });

    it('throws NotFoundException when no visible product matches', async () => {
      repo.findOneBy.mockResolvedValue(null);

      await expect(service.get('missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
