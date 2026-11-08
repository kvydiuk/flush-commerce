import { Module } from '@nestjs/common';
import { CartsService } from './carts.service.js';
import { CartsController } from './carts.controller.js';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Cart } from './entities/cart.entity.js';
import { CartItem } from './entities/cart-item.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature(([Cart, CartItem]))],
  controllers: [CartsController],
  providers: [CartsService],
})
export class CartsModule {}
