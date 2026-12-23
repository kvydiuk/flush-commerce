import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { PRODUCT_SORTS, type ProductSort } from '../product-sort.js';
import {
  LISTABLE_PRODUCT_STATUSES,
  ProductStatus,
  type ListableProductStatus,
} from '../product-status.enum.js';

export class ListProductsQueryDto {
  @ApiPropertyOptional({
    enum: LISTABLE_PRODUCT_STATUSES,
    default: ProductStatus.Active,
  })
  @IsOptional()
  @IsIn(LISTABLE_PRODUCT_STATUSES)
  status: ListableProductStatus = ProductStatus.Active;

  @ApiPropertyOptional({ enum: PRODUCT_SORTS, default: 'newest' })
  @IsOptional()
  @IsIn(PRODUCT_SORTS)
  sort: ProductSort = 'newest';

  @ApiPropertyOptional({ type: 'integer', minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    maximum: 50,
    default: 20,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 20;
}
