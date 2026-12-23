import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { createDataSourceOptions } from './database/database.options.js';
import { ProductsModule } from './modules/products/products.module.js';
import { catalogConfig } from './config/catalog.config.js';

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
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
