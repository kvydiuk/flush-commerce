# Catalog (Products) — Implementation Plan

Implements [`design.md`](./design.md). Risk IDs (RK1, RK2) refer to that document.

## 1. Files

```
src/
├── main.ts                                [MOD] call configureApp(app); Swagger at /docs when SWAGGER_ENABLED=true
├── app.setup.ts                           [NEW] configureApp(app): versioning + global ValidationPipe; shared with e2e
├── app.module.ts                          [MOD] ConfigModule.forRoot({ load: [catalogConfig] })
├── common/dto/error-response.dto.ts       [NEW] ErrorResponseDto
├── config/catalog.config.ts               [NEW] registerAs('catalog', () => ({ cacheControl }))
├── database/
│   ├── migrations/<ts>-CreateProducts.ts  [NEW] first migration in the repo
│   └── seeds/
│       ├── run-seeds.ts                   [NEW] standalone DataSource; upsert by sku; refuses NODE_ENV=production unless SEED_ALLOW_PROD=true
│       └── products.seed.ts               [NEW] fixtures: active/archived/draft mix, incl. equal created_at and price_amount (tie-break)
└── modules/products/
    ├── products.module.ts                 [MOD] TypeOrmModule.forFeature([Product]); providers ProductsService, ProductMapper; no exports yet
    ├── products.controller.ts             [MOD] version '1'; list() + get()
    ├── products.service.ts                [MOD] list() via QueryBuilder; get() via findOneBy
    ├── product-status.enum.ts             [NEW]
    ├── entities/product.entity.ts         [NEW]
    ├── dto/list-products.query.dto.ts     [NEW]
    ├── dto/product.dto.ts                 [NEW]
    ├── dto/product-page.dto.ts            [NEW]
    ├── mappers/product.mapper.ts          [NEW] the only place that shapes the payload
    ├── pagination/product-sort.ts         [NEW] PRODUCT_SORTS; sort → { column, direction, operator }
    └── pagination/product-cursor.ts       [NEW] encode/decode/validate (v1)
test/
├── support/global-setup.ts                [NEW] throwaway DB per run
└── products.e2e-spec.ts                   [NEW]
package.json                               [MOD] "seed": "node dist/database/seeds/run-seeds.js"
.env.example                               [MOD] SWAGGER_ENABLED, CATALOG_CACHE_CONTROL
```

Specs sit next to each unit (`*.spec.ts`).

## 2. Implementation notes

### Bootstrap

```ts
// app.setup.ts
app.enableVersioning({ type: VersioningType.URI });
app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));

// main.ts, after configureApp(app); placed after versioning so documented paths include /v1
if (process.env.SWAGGER_ENABLED === 'true') {
  const config = new DocumentBuilder().setTitle('flash-commerce API').setVersion('1').build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, config));
}
```

`forbidNonWhitelisted` is what turns unknown query params into 400s.

### Configuration

| Env var | Key | Default |
|---|---|---|
| `SWAGGER_ENABLED` | read in `main.ts` | `false` |
| `CATALOG_CACHE_CONTROL` | `catalog.cacheControl` | `public, max-age=30, s-maxage=60, stale-while-revalidate=30` |
| `SEED_ALLOW_PROD` | read by `run-seeds.ts` | unset |

There is no `env.validation.ts` yet, so `catalog.config.ts` applies its own defaults.

### Controller

```ts
@ApiTags('products')
@Controller({ path: 'products', version: '1' })
export class ProductsController {
  @Get()
  @ApiOperation({ operationId: 'listProducts' })
  @ApiOkResponse({ type: ProductPageDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiInternalServerErrorResponse({ type: ErrorResponseDto })
  list(@Query() query: ListProductsQueryDto, @Res({ passthrough: true }) res: Response): Promise<ProductPageDto>

  @Get(':productId')
  @ApiOperation({ operationId: 'getProduct' })
  @ApiOkResponse({ type: ProductDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiInternalServerErrorResponse({ type: ErrorResponseDto })
  get(@Param('productId', new ParseUUIDPipe()) productId: string, @Res({ passthrough: true }) res: Response): Promise<ProductDto>
}
```

- Both handlers call `res.setHeader('Cache-Control', config.get('catalog.cacheControl'))`. `@Header()` only accepts static values. Switch to a shared interceptor plus route metadata once more cached modules exist.
- No guard and no `@ApiBearerAuth`. The document defines no global security scheme, so both operations are public.

### Query DTO

| Field | Decorators |
|---|---|
| `status = 'active'` | `@IsOptional() @IsIn(['active','archived'])` `@ApiPropertyOptional({ enum, default })` |
| `sort = 'newest'` | `@IsOptional() @IsIn(PRODUCT_SORTS)` `@ApiPropertyOptional({ enum, default })` |
| `limit = 20` | `@IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50)` `@ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 50, default: 20 })` |
| `cursor` | `@IsOptional() @IsString() @MaxLength(512)` `@ApiPropertyOptional()` |

The cursor is decoded in the service, not in the DTO. Every response DTO field carries `@ApiProperty` matching the design schema, with `nullable: true` on `description` and `imageUrl`.

### Service

- **`list`:**
  - `createQueryBuilder('p').where('p.status = :status')`.
  - With a cursor, add a row-value `andWhere`: `(col, p.id) < (:k, :id)` for DESC sorts, `>` for ASC.
  - Then `.orderBy(column, dir).addOrderBy('p.id', dir).take(limit + 1)`.
  - If `limit + 1` rows come back, drop the last and encode `nextCursor` from the last kept row; otherwise `nextCursor: null`.
- **`get`:** `findOneBy({ id, status: In([Active, Archived]) })`; `null` → `NotFoundException(\`Product ${id} not found\`)`.
- **Cursor `k`:** `createdAt.toISOString()` for `newest`, `priceAmount` otherwise. Decode errors throw `BadRequestException('Invalid cursor')`.

### Entity & migration

- `@PrimaryGeneratedColumn('uuid')`.
- `@Column({ type: 'enum', enum: ProductStatus, enumName: 'product_status', default: Draft })`.
- `@CreateDateColumn` / `@UpdateDateColumn` with `{ type: 'timestamptz', precision: 3 }` (RK2).
- Explicit snake_case `name:` on every column; `CHECK` and index names as in the design (`CHK_products_*`, `IDX_products_status_*`, `UQ_products_*`).

Generate the migration, then review it:

```sh
pnpm migration:generate src/database/migrations/CreateProducts
pnpm migration:run
```

- Local Postgres is 17 and RDS must be ≥ 13, so no `pgcrypto` extension is needed.
- `DB_SYNCHRONIZE` stays `false`.

## 3. Tests

**Unit (Vitest)**

| Spec | Cases |
|---|---|
| `product-cursor.spec.ts` | Round-trip per sort; `k` type per sort; garbage, invalid base64 or unknown `v` → 400; `st`/`s` mismatch → 400. |
| `product.mapper.spec.ts` | All fields mapped; `null` description/imageUrl present as keys; ISO dates with ms. |
| `products.service.spec.ts` | Requests `limit + 1`, trims, sets `nextCursor`; last page → `null`; correct order and operator per sort; `get` filters out draft; missing → `NotFoundException`. |
| `products.controller.spec.ts` | Delegates to service; sets `Cache-Control` from config. |

**E2E.** `test/support/global-setup.ts` connects to the running Postgres 17 (compose locally, `services: postgres` in CI). It creates `flash_e2e_<ts>_<pid>`, runs migrations and the seed, and drops the database on teardown. The app is bootstrapped via `configureApp`.

1. List → 200, only active, newest first, `Cache-Control` set.
2. Walk all pages with `limit=2` for each sort → the union equals the active set with no duplicates, including tie rows (RK2).
3. `?status=archived` → only archived; `?status=draft` → 400.
4. `?limit=0`, `?limit=51`, `?sort=foo`, `?utm_source=x` → 400 `ErrorResponse`.
5. Cursor from `newest` reused with `price_asc` → 400.
6. Get active → 200; archived → 200; draft → 404; random UUID → 404; `not-a-uuid` → 400.
7. No body contains a `stock` or `quantity` key.
8. With `SWAGGER_ENABLED=true`, `/docs-json` contains both operationIds.

The existing `test/app.e2e-spec.ts` boots `AppModule`, which now needs the database. Either point it at the same setup, or delete it together with the hello route.

## 4. Rollout

1. Run the migration as a one-off ECS task (`CreateProducts`).
2. Run the seed task (non-prod only).
3. Update the ECS service.

There's no feature flag because the routes are new. To roll back, redeploy the previous task definition; the `products` table stays in place and is harmless.

## 5. Dependencies

- `@nestjs/swagger`, `class-validator`, `class-transformer`, `@nestjs/typeorm`, `typeorm` and `pg` are already in `package.json`.
- CI workflow (Postgres service for e2e): not yet written.
- CloudFront/WAF/RDS settings: Terraform, later (design §4).
