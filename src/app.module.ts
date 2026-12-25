import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { catalogConfig } from './config/catalog.config.js';
import { createDataSourceOptions } from './database/database.options.js';
import { HealthController } from './health/health.controller.js';
import { ProductsModule } from './modules/products/products.module.js';

@Module({
  imports: [
    // Env config
    ConfigModule.forRoot({ isGlobal: true, load: [catalogConfig] }),

    // DB connection
    TypeOrmModule.forRootAsync({
      useFactory: () => ({
        ...createDataSourceOptions(),
        autoLoadEntities: true,
      }),
    }),

    ProductsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
