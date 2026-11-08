import { Injectable } from '@nestjs/common';
import { UpdateCartDto } from './dto/update-cart.dto.js';
import { DataSource, Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { Cart } from './entities/cart.entity.js';
import { randomUUID } from 'node:crypto';

// Temporary test user ID; regenerated whenever the app restarts.
const TEST_USER_ID = randomUUID();

@Injectable()
export class CartsService {
  constructor(
    @InjectRepository(Cart)
    private readonly cartRepository: Repository<Cart>,
    private dataSource: DataSource,
  ) {}

  async findByUserId(userId: string = TEST_USER_ID): Promise<Cart> {
    const existing = await this.cartRepository.findOneBy({ userId: userId });
    if (existing) {
      return existing;
    }

    try {
      return await this.cartRepository.save(
        this.cartRepository.create({ userId }),
      );
    } catch (e: any) {
      console.log(e);
      if (e?.code === '23505') {
        return this.cartRepository.findOneByOrFail({ userId });
      }
      throw e;
    }
  }

  findAll() {
    return `This action returns all carts`;
  }

  findOne(id: number) {
    return `This action returns a #${id} cart`;
  }

  update(id: number, updateCartDto: UpdateCartDto) {
    return `This action updates a #${id} cart`;
  }

  remove(id: number) {
    return `This action removes a #${id} cart`;
  }
}
