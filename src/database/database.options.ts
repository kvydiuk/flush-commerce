import { join } from 'node:path';
import type { PostgresDataSourceOptions } from 'typeorm/driver/postgres/PostgresDataSourceOptions.js';

// TypeORM loads globbed files with Node's native import, which can't run TS sources
// (decorators, non-`type` imports). Under Vitest the app uses autoLoadEntities and the
// e2e global setup passes migration classes explicitly.
const compiled = !import.meta.filename.endsWith('.ts');

export function createDataSourceOptions(): PostgresDataSourceOptions {
  return {
    type: 'postgres',
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 5432),
    username: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    entities: compiled
      ? [join(import.meta.dirname, '..', '**', '*.entity.js')]
      : [],
    migrations: compiled
      ? [join(import.meta.dirname, 'migrations', '*.js')]
      : [],
    migrationsRun: false,
    // gen_random_uuid() is built into Postgres >= 13; 'pgcrypto' only selects it as the uuid default.
    uuidExtension: 'pgcrypto',
    installExtensions: false,
    synchronize: process.env.DB_SYNCHRONIZE === 'true',
    logging: process.env.DB_LOGGING === 'true',
  };
}
