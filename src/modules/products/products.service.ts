import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { ListProductsQueryDto } from './dto/list-products.query.dto.js';
import { ProductPageDto } from './dto/product-page.dto.js';
import { ProductDto } from './dto/product.dto.js';
import { Product } from './entities/product.entity.js';
import { ProductMapper } from './mappers/product.mapper.js';
import { PRODUCT_SORT_SPECS } from './product-sort.js';
import { LISTABLE_PRODUCT_STATUSES } from './product-status.enum.js';

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    private readonly mapper: ProductMapper,
  ) {}

  async list({
    status,
    sort,
    page,
    limit,
  }: ListProductsQueryDto): Promise<ProductPageDto> {
    const { column, direction } = PRODUCT_SORT_SPECS[sort];

    // `id` as the final key gives a total order, so OFFSET pages never overlap or skip tie rows.
    const [rows, total] = await this.products
      .createQueryBuilder('p')
      .where('p.status = :status', { status })
      .orderBy(column, direction)
      .addOrderBy('p.id', direction)
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      items: rows.map((row) => this.mapper.toDto(row)),
      page,
      limit,
      total,
    };
  }

  async get(id: string): Promise<ProductDto> {
    const product = await this.products.findOneBy({
      id,
      status: In([...LISTABLE_PRODUCT_STATUSES]),
    });
    if (!product) {
      throw new NotFoundException(`Product ${id} not found`);
    }
    return this.mapper.toDto(product);
  }
}
