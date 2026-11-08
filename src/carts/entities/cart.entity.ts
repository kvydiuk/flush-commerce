import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { CartItem } from './cart-item.entity.js';

@Entity('carts')
export class Cart {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id', type: 'uuid', nullable: false, unique: true })
  userId: string;

  @Column({ type: 'int', default: 0 })
  subtotal: number;

  @Column({ name: 'grand_total', type: 'int', default: 0 })
  grandTotal: number;

  @OneToMany(() => CartItem, (item) => item.cart, {
    cascade: true,
    eager: true,
  })
  items: CartItem[];

  updateTotals(subtotal: number, grandTotal: number): void {
    if (subtotal < 0 || grandTotal < 0)
      throw new Error('Totals cannot be negative');
    this.subtotal = subtotal;
    this.grandTotal = grandTotal;
  }
}
