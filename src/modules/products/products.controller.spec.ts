import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Response } from 'express';
import { catalogConfig } from '../../config/catalog.config.js';
import { ListProductsQueryDto } from './dto/list-products.query.dto.js';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';

const CACHE_CONTROL = 'public, max-age=1';

describe('ProductsController', () => {
  let controller: ProductsController;
  let service: {
    list: ReturnType<typeof vi.fn>;
    get: ReturnType<typeof vi.fn>;
  };
  let setHeader: ReturnType<typeof vi.fn>;
  let res: Response;

  beforeEach(async () => {
    service = { list: vi.fn(), get: vi.fn() };
    setHeader = vi.fn();
    res = { setHeader } as unknown as Response;

    const module = await Test.createTestingModule({
      controllers: [ProductsController],
      providers: [
        { provide: ProductsService, useValue: service },
        {
          provide: catalogConfig.KEY,
          useValue: { cacheControl: CACHE_CONTROL },
        },
      ],
    }).compile();

    controller = module.get(ProductsController);
  });

  describe('list', () => {
    it('delegates to the service and sets Cache-Control from config', async () => {
      const query = new ListProductsQueryDto();
      const page = { items: [], page: 1, limit: 20, total: 0 };
      service.list.mockResolvedValue(page);

      await expect(controller.list(query, res)).resolves.toBe(page);

      expect(service.list).toHaveBeenCalledWith(query);
      expect(setHeader).toHaveBeenCalledWith('Cache-Control', CACHE_CONTROL);
    });
  });

  describe('get', () => {
    it('delegates to the service and sets Cache-Control from config', async () => {
      const product = { id: 'a' };
      service.get.mockResolvedValue(product);

      await expect(controller.get('a', res)).resolves.toBe(product);

      expect(service.get).toHaveBeenCalledWith('a');
      expect(setHeader).toHaveBeenCalledWith('Cache-Control', CACHE_CONTROL);
    });

    it('does not set Cache-Control when the service throws', async () => {
      service.get.mockRejectedValue(new NotFoundException());

      await expect(controller.get('a', res)).rejects.toBeInstanceOf(
        NotFoundException,
      );

      expect(setHeader).not.toHaveBeenCalled();
    });
  });
});
