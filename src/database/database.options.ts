import { join } from 'node:path';
import type { DataSourceOptions } from 'typeorm';

const ext = import.meta.filename.endsWith('.ts') ? 'ts' : 'js';

export function createDataSourceOptions(): DataSourceOptions {
  return {
    type: 'postgres',
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 5432),
    username: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    entities: [join(import.meta.dirname, '..', '**', `*.entity.${ext}`)],
    migrations: [join(import.meta.dirname, 'migrations', `*.${ext}`)],
    migrationsRun: false,
    // gen_random_uuid() is built into Postgres >= 13; 'pgcrypto' only selects it as the uuid default.
    uuidExtension: 'pgcrypto',
    installExtensions: false,
    synchronize: process.env.DB_SYNCHRONIZE === 'true',
    logging: process.env.DB_LOGGING === 'true',
  };
}
