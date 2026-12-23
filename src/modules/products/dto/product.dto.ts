import { ApiProperty } from '@nestjs/swagger';
import {
  LISTABLE_PRODUCT_STATUSES,
  type ListableProductStatus,
} from '../product-status.enum.js';

export class ProductDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ maxLength: 64 })
  sku: string;

  @ApiProperty({ maxLength: 160 })
  slug: string;

  @ApiProperty({ maxLength: 200 })
  name: string;

  @ApiProperty({ type: 'string', nullable: true })
  description: string | null;

  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: 'Display-only price in minor units.',
  })
  priceAmount: number;

  @ApiProperty({ pattern: '^[A-Z]{3}$', example: 'AUD' })
  currency: string;

  @ApiProperty({ type: 'string', format: 'uri', nullable: true })
  imageUrl: string | null;

  @ApiProperty({ enum: LISTABLE_PRODUCT_STATUSES })
  status: ListableProductStatus;

  @ApiProperty({ type: 'string', format: 'date-time' })
  createdAt: string;

  @ApiProperty({ type: 'string', format: 'date-time' })
  updatedAt: string;
}
