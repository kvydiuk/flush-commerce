import { ApiProperty } from '@nestjs/swagger';
import { ProductDto } from './product.dto.js';

export class ProductPageDto {
  @ApiProperty({ type: [ProductDto], maxItems: 50 })
  items: ProductDto[];

  @ApiProperty({ type: 'integer', minimum: 1 })
  page: number;

  @ApiProperty({ type: 'integer', minimum: 1, maximum: 50 })
  limit: number;

  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: 'Matching products for this status',
  })
  total: number;
}
