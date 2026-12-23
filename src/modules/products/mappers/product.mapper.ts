import { Injectable } from '@nestjs/common';
import { ProductDto } from '../dto/product.dto.js';
import { Product } from '../entities/product.entity.js';
import type { ListableProductStatus } from '../product-status.enum.js';

@Injectable()
export class ProductMapper {
  toDto(product: Product): ProductDto {
    return {
      id: product.id,
      sku: product.sku,
      slug: product.slug,
      name: product.name,
      description: product.description ?? null,
      priceAmount: product.priceAmount,
      currency: product.currency,
      imageUrl: product.imageUrl ?? null,
      status: product.status as ListableProductStatus,
      createdAt: product.createdAt.toISOString(),
      updatedAt: product.updatedAt.toISOString(),
    };
  }
}
