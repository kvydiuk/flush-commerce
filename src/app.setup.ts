import {
  type INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';

// Shared by main.ts and e2e tests so both run the same pipeline.
export function configureApp(app: INestApplication): void {
  app.enableVersioning({ type: VersioningType.URI });
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      // Unknown query params → 400; bounds the CDN cache key space.
      forbidNonWhitelisted: true,
    }),
  );
}
