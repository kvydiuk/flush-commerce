import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { ProductStatus } from '../product-status.enum.js';

@Entity({ name: 'products' })
@Unique('UQ_products_sku', ['sku'])
@Unique('UQ_products_slug', ['slug'])
@Check('CHK_products_price_amount', `"price_amount" >= 0`)
@Check('CHK_products_currency', `"currency" ~ '^[A-Z]{3}$'`)
@Index('IDX_products_status_created_at_id', ['status', 'createdAt', 'id'])
@Index('IDX_products_status_price_amount_id', ['status', 'priceAmount', 'id'])
export class Product {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id: string;

  @Column({ name: 'sku', type: 'varchar', length: 64 })
  sku: string;

  @Column({ name: 'slug', type: 'varchar', length: 160 })
  slug: string;

  @Column({ name: 'name', type: 'varchar', length: 200 })
  name: string;

  @Column({ name: 'description', type: 'text', nullable: true })
  description: string | null;

  @Column({ name: 'price_amount', type: 'integer' })
  priceAmount: number;

  @Column({ name: 'currency', type: 'char', length: 3, default: 'AUD' })
  currency: string;

  @Column({ name: 'image_url', type: 'varchar', length: 2048, nullable: true })
  imageUrl: string | null;

  @Column({
    name: 'status',
    type: 'enum',
    enum: ProductStatus,
    enumName: 'product_status',
    default: ProductStatus.Draft,
  })
  status: ProductStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
