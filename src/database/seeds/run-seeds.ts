import { existsSync } from 'node:fs';
import { DataSource } from 'typeorm';
import { createDataSourceOptions } from '../database.options.js';
import { seedProducts } from './products.seed.js';

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

if (
  process.env.NODE_ENV === 'production' &&
  process.env.SEED_ALLOW_PROD !== 'true'
) {
  console.error(
    'Refusing to seed with NODE_ENV=production. Set SEED_ALLOW_PROD=true to override.',
  );
  process.exit(1);
}

const dataSource = new DataSource(createDataSourceOptions());
await dataSource.initialize();
try {
  const count = await seedProducts(dataSource);
  console.log(`Seeded ${count} products`);
} finally {
  await dataSource.destroy();
}
