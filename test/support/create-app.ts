import { existsSync } from 'node:fs';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { inject } from 'vitest';

export async function createTestApp(): Promise<INestApplication> {
  if (existsSync('.env')) {
    process.loadEnvFile('.env');
  }
  process.env.DB_NAME = inject('e2eDbName');
  // Schema comes from migrations; never let a local .env turn on synchronize here.
  process.env.DB_SYNCHRONIZE = 'false';
  process.env.DB_LOGGING = 'false';

  // Imported after env is set, because ConfigModule/TypeORM read it on load.
  const { AppModule } = await import('../../src/app.module.js');
  const { configureApp } = await import('../../src/app.setup.js');

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  return app;
}
