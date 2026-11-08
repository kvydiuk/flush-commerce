import { Controller, Get, Post, Body, Patch, Param, Delete } from '@nestjs/common';
import { CartsService } from './carts.service.js';
import { UpdateCartDto } from './dto/update-cart.dto.js';

@Controller({ path: 'user/:userId/cart', version: '1' })
export class CartsController {
  constructor(private readonly cartsService: CartsService) {}

  @Get()
  findCart(@Param('userId') userId: string) {
    return this.cartsService.findByUserId(userId);
  }

  @Get()
  findAll() {
    return this.cartsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.cartsService.findOne(+id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateCartDto: UpdateCartDto) {
    return this.cartsService.update(+id, updateCartDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.cartsService.remove(+id);
  }
}
