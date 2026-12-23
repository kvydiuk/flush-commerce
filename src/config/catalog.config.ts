import { registerAs } from '@nestjs/config';

export const DEFAULT_CATALOG_CACHE_CONTROL =
  'public, max-age=30, s-maxage=60, stale-while-revalidate=30';

export interface CatalogConfig {
  cacheControl: string;
}

export const catalogConfig = registerAs('catalog', (): CatalogConfig => ({
  cacheControl:
    process.env.CATALOG_CACHE_CONTROL?.trim() || DEFAULT_CATALOG_CACHE_CONTROL,
}));
