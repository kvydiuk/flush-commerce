/// <reference types="vite/client" />
import { existsSync } from 'node:fs';
import { DataSource } from 'typeorm';
import type { TestProject } from 'vitest/node';
import { createDataSourceOptions } from '../../src/database/database.options.js';
import { seedProducts } from '../../src/database/seeds/products.seed.js';
import { Product } from '../../src/modules/products/entities/product.entity.js';

declare module 'vitest' {
  export interface ProvidedContext {
    e2eDbName: string;
  }
}

// Connects to the always-present `postgres` DB to create/drop the throwaway one.
async function admin(sql: string): Promise<void> {
  const dataSource = new DataSource({
    ...createDataSourceOptions(),
    database: 'postgres',
    entities: [],
    migrations: [],
    logging: false,
  });
  await dataSource.initialize();
  try {
    await dataSource.query(sql);
  } finally {
    await dataSource.destroy();
  }
}

export default async function setup(project: TestProject) {
  if (existsSync('.env')) {
    process.loadEnvFile('.env');
  }

  const dbName = `flash_e2e_${Date.now()}_${process.pid}`;
  await admin(`CREATE DATABASE "${dbName}"`);

  const dataSource = new DataSource({
    ...createDataSourceOptions(),
    database: dbName,
    entities: [Product],
    migrations: Object.values(
      import.meta.glob<Record<string, Function>>(
        '../../src/database/migrations/*.ts',
        { eager: true },
      ),
    ).flatMap((module) => Object.values(module)),
    synchronize: false,
    logging: false,
  });

  try {
    await dataSource.initialize();
    await dataSource.runMigrations();
    await seedProducts(dataSource);
  } catch (error) {
    await admin(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    throw error;
  } finally {
    if (dataSource.isInitialized) await dataSource.destroy();
  }

  project.provide('e2eDbName', dbName);

  return async () => {
    await admin(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  };
}
