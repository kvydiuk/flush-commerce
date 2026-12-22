# Catalog (Products) — Implementation Plan

## 1. Objective

Deliver the read-only product catalog for the storefront: `GET /v1/products` (keyset-paginated list) and `GET /v1/products/{productId}` (detail), implemented in the existing `ProductsModule` scaffold (`src/modules/products/products.module.ts:5-9`). Responses are anonymous, contain no per-cart/per-user data and are designed to be cached by the CDN (`docs/design.md` → Business logic → Catalog).

**Most important constraint:** catalog responses are cacheable and therefore possibly stale — they MUST NOT carry stock, and the `priceAmount` they return is display-only for checkout purposes. Cart/Orders must re-read price from `products` on the primary at add-to-cart/checkout time (see §7.1 RK1).

| Tag | Requirement |
|---|---|
| R1 | List products with `status` filter (`active` default, `archived`), sort (`newest`, `price_asc`, `price_desc`), keyset pagination (`limit` ≤ 50, opaque `cursor`). |
| R2 | Get one product by UUID; `draft` products are invisible (404). |
| R3 | Responses are CDN-cacheable: explicit `Cache-Control`, no cookies/auth read, deterministic for a given URL. |
| R4 | Input is validated; invalid input → 400 with the shared `ErrorResponse`. |
| R5 | Endpoints documented with `@nestjs/swagger`; docs served at `/docs` outside prod. |
| R6 | Money is integer minor units + ISO-4217 currency. |
| R7 | No stock in catalog payloads. Live stock is owned by the Inventory module (future Inventory design, not yet written). |

### 1.1 Scope & boundaries

- **Module:** `ProductsModule` (`src/modules/products/`). **Boundary:** `ProductsController` (HTTP). **Delegates to:** `ProductsService` → TypeORM `Repository<Product>` (QueryBuilder for keyset).
- **Sync request/response**, read-only. Single RDS primary for MVP; the read path is replica-safe (no `FOR UPDATE`, no write) so it can move to a reader endpoint later without code changes beyond the DataSource.
- **Decoupled from Inventory:** catalog has no knowledge of `inventory` rows. Inventory will own the `inventory` table (FK `inventory.product_id → products.id`) and the live stock endpoint. Tradeoff: storefront makes two calls (cached product + uncached stock) instead of one — accepted, because merging stock into the product payload would make it uncacheable.
- **Deliberately NOT done:** no write/admin API (admin UI out of scope, `docs/design.md` "Out of scope"), no categories/variants/search, no in-app cache (Redis), no SQS events, no images upload (S3) — `imageUrl` is a stored URL, no exports to other modules in this iteration (see §7.1 RK1 for the planned export), **no Terraform changes** (AWS requirements in §3.5 / §5 are a handoff list for the infra work).
- **Data entry:** products are loaded by a seed script (§3.2 `src/database/seeds/`), run locally or as a one-off ECS task like migrations.

## 2. Endpoints / Interfaces

Both routes share the `Product` schema (`components/schemas/Product`); the list wraps it in `ProductPage`.

**Route shape.** `main.ts:7` enables `VersioningType.URI` with no global prefix, so routes are `/v1/...`. Controller declaration: `@Controller({ path: 'products', version: '1' })` — `[MOD]` of `products.controller.ts:4`, which currently has no version.

**Auth.** None (public). No guard, no `@ApiBearerAuth`. OpenAPI `security: []`. Rate limiting is AWS WAF (`docs/design.md`), not `@nestjs/throttler`.

**Errors.** Nest built-in `HttpException` body, documented once as `ErrorResponse`:

| Exception | Status | When |
|---|---|---|
| `BadRequestException` (from global `ValidationPipe`, `ParseUUIDPipe`, cursor codec) | 400 | bad `limit`/`sort`/`status`, unknown query param, malformed/mismatched `cursor`, non-UUID `productId` |
| `NotFoundException` | 404 | product missing or `status = 'draft'` |
| unhandled | 500 | DB error |

### 2.1 `GET /v1/products` — list products (R1, R3, R4)

```yaml
paths:
  /v1/products:
    get:
      operationId: listProducts
      tags: [products]
      summary: List catalog products (keyset-paginated, CDN-cacheable)
      security: []
      parameters:
        - in: query
          name: status
          required: false
          schema: { type: string, enum: [active, archived], default: active }
          description: Product lifecycle filter. `draft` is never exposed.
          example: active
        - in: query
          name: sort
          required: false
          schema: { type: string, enum: [newest, price_asc, price_desc], default: newest }
          description: Ordering. Tie-break is always `id` in the same direction.
          example: newest
        - in: query
          name: limit
          required: false
          schema: { type: integer, minimum: 1, maximum: 50, default: 20 }
          example: 20
        - in: query
          name: cursor
          required: false
          schema: { type: string, maxLength: 512 }
          description: Opaque value from a previous `nextCursor`. Must be used with the same `status` and `sort`.
          example: eyJ2IjoxLCJzdCI6ImFjdGl2ZSIsInMiOiJuZXdlc3QiLCJrIjoiMjAyNi0xMS0xMFQwMzoxMjo0NS4xMjNaIiwiaWQiOiI3YjFlLi4uIn0
      responses:
        '200':
          description: One page of products
          headers:
            Cache-Control: { schema: { type: string }, example: 'public, max-age=30, s-maxage=60, stale-while-revalidate=30' }
          content:
            application/json:
              schema: { $ref: '#/components/schemas/ProductPage' }
        '400':
          description: Invalid query parameter or cursor
          content:
            application/json:
              schema: { $ref: '#/components/schemas/ErrorResponse' }
        '500':
          content:
            application/json:
              schema: { $ref: '#/components/schemas/ErrorResponse' }
```

**Query DTO** `ListProductsQueryDto` ⇆ the parameters above:

| Field | Decorators | Notes |
|---|---|---|
| `status` | `@IsOptional() @IsIn(['active','archived'])` `@ApiPropertyOptional({ enum: ['active','archived'], default: 'active' })` | default applied in DTO initializer |
| `sort` | `@IsOptional() @IsIn(PRODUCT_SORTS)` `@ApiPropertyOptional({ enum: PRODUCT_SORTS, default: 'newest' })` | `PRODUCT_SORTS = ['newest','price_asc','price_desc'] as const` |
| `limit` | `@IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50)` `@ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 50, default: 20 })` | |
| `cursor` | `@IsOptional() @IsString() @MaxLength(512)` `@ApiPropertyOptional({ type: 'string' })` | decoded in service, not DTO |

Requires global `ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true })` (`[MOD] main.ts`). `forbidNonWhitelisted` rejects unknown params (e.g. `?utm_source=`) with 400 — keeps the CDN cache key space bounded (R3); the CloudFront cache policy must also whitelist only `status,sort,limit,cursor` (§3.5).

**Lookup** (`ProductsService.list`), e.g. `sort=newest`:

```sql
SELECT ... FROM products p
WHERE p.status = :status
  AND (p.created_at, p.id) < (:cursorCreatedAt, :cursorId)   -- only when cursor present
ORDER BY p.created_at DESC, p.id DESC
LIMIT :limit + 1                                              -- +1 row detects next page
```

`price_asc` → `(p.price_amount, p.id) > (:k, :id) ORDER BY price_amount ASC, id ASC`; `price_desc` → `<` and `DESC, DESC`. Built with `createQueryBuilder('p')` and a row-value `andWhere`. If `limit + 1` rows return, drop the last and emit `nextCursor` from the last kept row; else `nextCursor: null`.

**Cursor codec** (`pagination/product-cursor.ts`): `base64url(JSON.stringify({ v: 1, st: status, s: sort, k: <sort key>, id }))`. `k` is `createdAt.toISOString()` for `newest`, `priceAmount` (integer) otherwise. Decode failures, unknown `v`, or `st`/`s` ≠ request → `BadRequestException('Invalid cursor')`. Not signed: tampering can only move the page window within publicly visible rows (statuses filtered server-side). Changing the encoding requires bumping `v` — old cursors then 400; clients restart from page 1.

**Nest decorator mapping**

```ts
@ApiTags('products')
@Controller({ path: 'products', version: '1' })
export class ProductsController {
  @Get()
  @ApiOperation({ operationId: 'listProducts', summary: 'List catalog products' })
  @ApiOkResponse({ type: ProductPageDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiInternalServerErrorResponse({ type: ErrorResponseDto })
  list(
    @Query() query: ListProductsQueryDto,
    @Res({ passthrough: true }) res: Response,             // sets Cache-Control from catalog.cacheControl (§4)
  ): Promise<ProductPageDto>
}
```

`@Header()` only accepts a static value, so `Cache-Control` is set via `res.setHeader` using `ConfigService` to stay inside DI (alternative in §7.2 Q3). `get()` does the same.

### 2.2 `GET /v1/products/{productId}` — get product (R2, R3, R4)

```yaml
paths:
  /v1/products/{productId}:
    get:
      operationId: getProduct
      tags: [products]
      summary: Get one catalog product
      security: []
      parameters:
        - in: path
          name: productId
          required: true
          schema: { type: string, format: uuid }
          description: Product primary key (`products.id`).
          example: 7b1e6c2a-3f4d-4b8e-9a51-2c0d8f6e1a77
      responses:
        '200':
          description: The product
          headers:
            Cache-Control: { schema: { type: string }, example: 'public, max-age=30, s-maxage=60, stale-while-revalidate=30' }
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Product' }
        '400':
          description: productId is not a UUID
          content:
            application/json:
              schema: { $ref: '#/components/schemas/ErrorResponse' }
        '404':
          description: Not found or draft
          content:
            application/json:
              schema: { $ref: '#/components/schemas/ErrorResponse' }
        '500':
          content:
            application/json:
              schema: { $ref: '#/components/schemas/ErrorResponse' }
```

- Param: `@Param('productId', new ParseUUIDPipe()) productId: string` → 400 on non-UUID (avoids a Postgres `invalid input syntax for type uuid` 500).
- Lookup: `productRepository.findOneBy({ id: productId, status: In(['active', 'archived']) })`; `null` → `NotFoundException(\`Product ${productId} not found\`)`. Archived products stay resolvable so links from past orders/marketing don't 404; clients use `status` to disable "add to cart".
- 404 responses carry no `Cache-Control` (exception filter path) → CloudFront applies the cache policy default TTL (must be 0, §3.5), so a product published after a 404 is visible immediately.

```ts
@Get(':productId')
@ApiOperation({ operationId: 'getProduct', summary: 'Get one catalog product' })
@ApiParam({ name: 'productId', type: 'string', format: 'uuid' })
@ApiOkResponse({ type: ProductDto })
@ApiBadRequestResponse({ type: ErrorResponseDto })
@ApiNotFoundResponse({ type: ErrorResponseDto })
@ApiInternalServerErrorResponse({ type: ErrorResponseDto })
get(@Param('productId', new ParseUUIDPipe()) productId: string): Promise<ProductDto>
```

### 2.3 Live stock (reference only, R7)

Owned by the Inventory module; its contract belongs in the future Inventory design (not yet written). Catalog requirements to carry into it: uncached (`Cache-Control: no-store` + a CloudFront behaviour with `CachingDisabled`), keyed by `products.id`. If Inventory chooses a path under `/v1/products/*` (e.g. `/v1/products/{productId}/stock`), the CloudFront behaviour for it must be ordered **before** the cached `/v1/products*` behaviour — otherwise stock gets cached. Inventory owns that route in its own controller; catalog does not import it.

## 3. High-Level Solution Design

`ProductsModule` = `ProductsController` → `ProductsService` → `Repository<Product>` (`TypeOrmModule.forFeature([Product])`). Pure read path, no cross-module imports. `ProductMapper` converts entities to DTOs; `ProductCursor` encodes/decodes keyset cursors.

### 3.1 Architecture & AWS topology

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser / storefront
    participant WAF as AWS WAF (rate rules)
    participant CF as CloudFront (cache policy: catalog)
    participant ALB as ALB
    participant ECS as ECS Fargate task (Nest API)
    participant RDS as RDS Postgres (primary)

    B->>CF: GET /v1/products?sort=newest&limit=20
    CF->>WAF: evaluate
    alt cache HIT (≤ s-maxage)
        CF-->>B: 200 (cached)
    else MISS / stale
        CF->>ALB: forward (query whitelist, no cookies/Authorization)
        ALB->>ECS: /v1/products
        ECS->>ECS: ValidationPipe → ProductsController.list
        ECS->>RDS: keyset SELECT ... LIMIT 21
        RDS-->>ECS: rows
        ECS-->>CF: 200 + Cache-Control + ETag
        CF-->>B: 200
    end
    Note over B,RDS: Stock is a separate uncached request to the Inventory endpoint (§2.3)
```

Express's default weak `ETag` lets CloudFront revalidate with `If-None-Match` and receive `304` from origin after expiry.

### 3.2 Directory structure

```
src/
├── main.ts                                   [MOD] global ValidationPipe (R4); Swagger setup when SWAGGER_ENABLED=true (R5)
├── app.module.ts                             [MOD] ConfigModule.forRoot gets `load: [catalogConfig]` (R3); ProductsModule already imported (app.module.ts:22)
├── common/
│   └── dto/
│       └── error-response.dto.ts             [NEW] ErrorResponseDto ⇆ components/schemas/ErrorResponse
├── config/
│   └── catalog.config.ts                     [NEW] registerAs('catalog', …): cacheControl string (R3), §4
├── database/
│   ├── database.options.ts                   (context) entity glob :14 picks up products/entities/*.entity.*; migrations glob :15
│   ├── migrations/
│   │   └── <ts>-CreateProducts.ts            [NEW] products table, enum, checks, indexes (§3.3)
│   └── seeds/
│       ├── run-seeds.ts                      [NEW] standalone DataSource (reuses data-source.ts); upsert by sku; refuses NODE_ENV=production unless SEED_ALLOW_PROD=true
│       └── products.seed.ts                  [NEW] fixture products (active/archived/draft mix)
└── modules/products/
    ├── products.module.ts                    [MOD] imports: [TypeOrmModule.forFeature([Product])]; controllers: [ProductsController];
    │                                               providers: [ProductsService, ProductMapper]; exports: [] (see §7.1 RK1)
    ├── products.controller.ts                [MOD] version '1'; list() + get(); Swagger decorators; Cache-Control (R1,R2,R3)
    ├── products.controller.spec.ts           [MOD] mocks ProductsService; header + param pipe tests
    ├── products.service.ts                   [MOD] list(query): ProductPageDto (keyset QB); get(id): ProductDto
    ├── products.service.spec.ts              [MOD] repository/QB mocked; cursor & 404 behaviour
    ├── entities/
    │   └── product.entity.ts                 [NEW] Product ⇆ products table
    ├── dto/
    │   ├── list-products.query.dto.ts        [NEW] ListProductsQueryDto ⇆ GET /v1/products parameters
    │   ├── product.dto.ts                    [NEW] ProductDto ⇆ components/schemas/Product
    │   └── product-page.dto.ts               [NEW] ProductPageDto ⇆ components/schemas/ProductPage
    ├── mappers/
    │   ├── product.mapper.ts                 [NEW] Product → ProductDto (only place that shapes the payload)
    │   └── product.mapper.spec.ts            [NEW]
    ├── pagination/
    │   ├── product-sort.ts                   [NEW] PRODUCT_SORTS, sort → {column, direction} map
    │   ├── product-cursor.ts                 [NEW] encode/decode/validate cursor (v1)
    │   └── product-cursor.spec.ts            [NEW]
    └── product-status.enum.ts                [NEW] ProductStatus { Draft='draft', Active='active', Archived='archived' }
test/
├── products.e2e-spec.ts                      [NEW] runs against a throwaway DB created on the compose/CI Postgres (migrations + seed)
└── app.e2e-spec.ts                           (context) boots AppModule; will need the same DB
package.json                                  [MOD] scripts: "seed": "node dist/database/seeds/run-seeds.js"; deps §5
.env.example                                  [MOD] SWAGGER_ENABLED, CATALOG_CACHE_CONTROL
```

Out of this plan: `infra/**` (Terraform — handled separately; requirements in §3.5).

### 3.3 Data model

**Entity `Product`** → table `products`. Conventions: UUID PK, snake_case `name:` on columns, money as `int`.

| Column         | Type                                                | Null | Default             | Notes                                                                                                         |
|----------------|-----------------------------------------------------|------|---------------------|---------------------------------------------------------------------------------------------------------------|
| `id`           | `uuid`                                              | no   | `gen_random_uuid()` | `@PrimaryGeneratedColumn('uuid')`                                                                             |
| `sku`          | `varchar(64)`                                       | no   | —                   | `UQ_products_sku`; business key for seeding (upsert)                                                          |
| `slug`         | `varchar(160)`                                      | no   | —                   | `UQ_products_slug`; for future slug routes, emitted now for URLs                                              |
| `name`         | `varchar(200)`                                      | no   | —                   |                                                                                                               |
| `description`  | `text`                                              | yes  | `NULL`              |                                                                                                               |
| `price_amount` | `integer`                                           | no   | —                   | minor units; `CHK_products_price_amount_non_negative` (`price_amount >= 0`)                                   |
| `currency`     | `char(3)`                                           | no   | `'AUD'`             | `CHK_products_currency_format` (`currency ~ '^[A-Z]{3}$'`); single currency in MVP (multi-store out of scope) |
| `image_url`    | `varchar(2048)`                                     | yes  | `NULL`              | absolute https URL; no S3 integration                                                                         |
| `status`       | enum `product_status` (`draft`,`active`,`archived`) | no   | `'draft'`           | `@Column({ type: 'enum', enum: ProductStatus, enumName: 'product_status' })`                                  |
| `created_at`   | `timestamptz(3)`                                    | no   | `now()`             | `@CreateDateColumn({ type: 'timestamptz', precision: 3 })` — see RISKY note                                   |
| `updated_at`   | `timestamptz(3)`                                    | no   | `now()`             | `@UpdateDateColumn({ type: 'timestamptz', precision: 3 })`                                                    |

**Indexes** (each serves both ASC and DESC scans):

- `IDX_products_status_created_at_id` on `(status, created_at, id)` — `sort=newest`.
- `IDX_products_status_price_amount_id` on `(status, price_amount, id)` — `price_asc` / `price_desc`.
- Unique: `sku`, `slug`. PK covers `getProduct`.

**RISKY — keyset precision (§7.1 RK2).** JS `Date` has ms precision; default `timestamptz` has µs. A cursor built from a truncated `created_at` would skip/duplicate rows on the boundary. Fix: column precision `3` (ms), so the DB value round-trips exactly through `toISOString()`. Any later change to precision invalidates cursors → bump cursor `v`.

**Migration:** `pnpm migration:generate src/database/migrations/CreateProducts` (script `package.json` builds first, uses `dist/database/data-source.js`). Review the generated file: add `CREATE EXTENSION IF NOT EXISTS pgcrypto` only if targeting PG < 13 (local is `postgres:17-alpine`, `docker-compose.yml`; RDS must be ≥ 13). New table only → backward-compatible, zero-downtime. `src/database/migrations/` does not exist yet; this is the first migration. Run via the one-off ECS task before the service update (`docs/design.md` → Migrations); locally `pnpm migration:run`. `DB_SYNCHRONIZE` stays `false` (`.env.example`).

**Durability:** all fields are plain columns of a durable table; no transient source (cart/TTL) is read. Price and name are **live**, not snapshotted — Orders must snapshot `name`, `price_amount`, `currency` onto order lines at checkout (requirement for the future Orders design, not yet written).

**Downstream FK:** Inventory (`inventory.product_id`) and Cart (`cart_items.product_id`) will reference `products.id`. Products are never hard-deleted — retired via `status='archived'` — so those FKs can use `ON DELETE RESTRICT`.

### 3.4 Response contract

Legend: `[ALL]` both routes · `[LIST]` list envelope only · `[NEW]` everything here is new (no prior endpoint).

**Null policy:** nullable fields (`description`, `imageUrl`) are always **emitted as `null`**, never omitted (no `ClassSerializerInterceptor`; the mapper builds plain objects). OpenAPI marks them `nullable: true, required: true`. **Money:** `priceAmount` integer minor units, authoritative for display only (see §1 constraint); `currency` ISO-4217. No formatted price strings — formatting is the client's job (`Intl.NumberFormat`).

```yaml
components:
  schemas:
    Product:
      type: object
      required: [id, sku, slug, name, description, priceAmount, currency, imageUrl, status, createdAt, updatedAt]
      properties:
        id:          { type: string, format: uuid }
        sku:         { type: string, maxLength: 64 }
        slug:        { type: string, maxLength: 160 }
        name:        { type: string, maxLength: 200 }
        description: { type: string, nullable: true }
        priceAmount: { type: integer, minimum: 0, description: Minor units of `currency` }
        currency:    { type: string, pattern: '^[A-Z]{3}$' }
        imageUrl:    { type: string, format: uri, nullable: true }
        status:      { type: string, enum: [active, archived] }
        createdAt:   { type: string, format: date-time }
        updatedAt:   { type: string, format: date-time }
    ProductPage:
      type: object
      required: [items, nextCursor]
      properties:
        items:      { type: array, items: { $ref: '#/components/schemas/Product' }, maxItems: 50 }
        nextCursor: { type: string, nullable: true }
    ErrorResponse:
      type: object
      required: [statusCode, message]
      properties:
        statusCode: { type: integer, example: 400 }
        message:
          oneOf:
            - { type: string }
            - { type: array, items: { type: string } }
          example: ['limit must not be greater than 50']
        error: { type: string, example: Bad Request }
```

`GET /v1/products?sort=newest&limit=2` → 200:

```jsonc
{
  "items": [                                             // [LIST] array<Product>, length ≤ limit; ordered per `sort`, tie-break id
    {
      "id": "7b1e6c2a-3f4d-4b8e-9a51-2c0d8f6e1a77",       // [ALL] string(uuid) — product.id
      "sku": "TEE-BLK-M",                                // [ALL] string — product.sku
      "slug": "classic-black-tee",                       // [ALL] string — product.slug
      "name": "Classic Black Tee",                       // [ALL] string — product.name (LIVE, not snapshotted)
      "description": "Heavyweight 220gsm cotton tee.",   // [ALL] string|null — product.description; null emitted
      "priceAmount": 3995,                               // [ALL] integer minor units — product.priceAmount (LIVE; display-only for checkout, RK1)
      "currency": "AUD",                                 // [ALL] string ISO-4217 — product.currency
      "imageUrl": "https://cdn.flash-commerce.example/p/tee-blk.jpg", // [ALL] string(uri)|null — product.imageUrl
      "status": "active",                                // [ALL] enum active|archived — product.status (draft never reaches mapper)
      "createdAt": "2026-11-10T03:12:45.123Z",           // [ALL] string(date-time) UTC, ms — product.createdAt.toISOString()
      "updatedAt": "2026-11-12T22:01:09.004Z"            // [ALL] string(date-time) UTC, ms — product.updatedAt.toISOString()
    },
    {
      "id": "2c9f0d1e-8a6b-4f3c-b2d7-5e1a9c4b6f20",       // each element = Product (full shape above)
      "sku": "HOOD-GRY-L",
      "slug": "grey-zip-hoodie",
      "name": "Grey Zip Hoodie",
      "description": null,
      "priceAmount": 8900,
      "currency": "AUD",
      "imageUrl": null,
      "status": "active",
      "createdAt": "2026-11-09T08:40:00.000Z",
      "updatedAt": "2026-11-09T08:40:00.000Z"
    }
  ],
  "nextCursor": "eyJ2IjoxLCJzdCI6ImFjdGl2ZSIsInMiOiJuZXdlc3QiLCJrIjoiMjAyNi0xMS0wOVQwODo0MDowMC4wMDBaIiwiaWQiOiIyYzlmMGQxZS04YTZiLTRmM2MtYjJkNy01ZTFhOWM0YjZmMjAifQ"
                                                         // [LIST] string|null — ProductCursor.encode(lastKeptRow) when a (limit+1)th row exists, else null
}
```

`GET /v1/products/{productId}` → 200 returns one `Product` (same shape as an `items[]` element). Neither payload contains stock (R7).

DTO mapping: `ProductDto` ⇆ `Product`, `ProductPageDto` ⇆ `ProductPage`, `ErrorResponseDto` ⇆ `ErrorResponse`. Every DTO field carries `@ApiProperty` matching the schema above, e.g. `@ApiProperty({ type: 'integer', minimum: 0, example: 3995, description: 'Minor units of currency' }) priceAmount: number;` and `@ApiProperty({ type: 'string', nullable: true, example: null }) description: string | null;`.

### 3.5 Operational & AWS requirements (handoff for Terraform)

No `infra/` changes in this plan. The infra work must provide:

| Resource | Requirement |
|---|---|
| CloudFront distribution → ALB origin | Behaviour `/v1/products*`: cache policy with query-string whitelist `status,sort,limit,cursor`; no cookies; no headers (esp. not `Authorization`) in cache key; **min TTL 0, default TTL 0, max TTL 300** so origin `Cache-Control` drives caching and errors without it are not cached. Origin request policy forwards nothing else. |
| CloudFront behaviour for stock (Inventory) | `CachingDisabled`, ordered before `/v1/products*` if under that path (§2.3). |
| AWS WAF | Rate-based rule on the distribution (`docs/design.md`). |
| RDS Postgres | Engine ≥ 13 (`gen_random_uuid()`). |
| ECS task role | No new IAM actions — catalog uses only the existing DB connection. |
| ECS env | `SWAGGER_ENABLED`, `CATALOG_CACHE_CONTROL` (§4). |

**Non-functional targets:** origin p95 < 50 ms for both routes at `limit=50` (index-only range scan + PK fetch); payload ≤ ~40 KB at `limit=50`; CloudFront hit ratio ≥ 90% during a flash sale, so origin RPS ≈ 10% of edge RPS.

**Observability:** CloudFront `CacheHitRate` alarm (< 80% for 5 min), ALB `TargetResponseTime` p95 alarm on `/v1/products*`, ALB 5xx alarm. Structured logging (`src/common/` pino, per `docs/design.md`) does not exist yet; until it does, rely on ALB access logs. No remote calls → no tracing spans needed.

**Rollout:** 1) deploy migration task (`CreateProducts`), 2) run seed task (non-prod), 3) update ECS service. No feature flag — new routes only. Rollback: redeploy previous task definition; the `products` table is left in place (harmless, forward-compatible).

**Cache invalidation:** price/status edits are visible within `max-age + s-maxage + stale-while-revalidate` (≤ 120 s with defaults). Urgent changes: `aws cloudfront create-invalidation --paths '/v1/products*'`. Acceptable because price is not authoritative for checkout (RK1).

## 4. Configuration & secrets

| Env var | `ConfigService` key | Default | Purpose |
|---|---|---|---|
| `SWAGGER_ENABLED` | `SWAGGER_ENABLED` (read in `main.ts`) | `false` | Mount docs at `/docs` (R5). `true` in local/dev only. |
| `CATALOG_CACHE_CONTROL` | `catalog.cacheControl` | `public, max-age=30, s-maxage=60, stale-while-revalidate=30` | `Cache-Control` for 200s on both routes (R3). |
| `DB_*` | existing (`database.options.ts:9-13`) | — | Unchanged; in AWS injected from Secrets Manager via task-definition `secrets` (`docs/design.md`). |
| `SEED_ALLOW_PROD` | read by `run-seeds.ts` only | unset | Guard against seeding prod. |

No new secrets. `src/config/env.validation.ts` from `docs/design.md` doesn't exist yet; until it does, `catalog.config.ts` applies defaults itself.

**Swagger wiring (`main.ts`):**

```ts
app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
if (process.env.SWAGGER_ENABLED === 'true') {
  const config = new DocumentBuilder().setTitle('flash-commerce API').setVersion('1').build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, config));
}
```

Placed after `app.enableVersioning(...)` (`main.ts:7`) so documented paths include `/v1`. Disabled in prod by default.

## 5. Dependencies

| Package / resource | Why | Status |
|---|---|---|
| `@nestjs/swagger` (v12-compatible) | Decorators + `/docs` (R5) | **missing** — `pnpm add @nestjs/swagger` |
| `class-validator`, `class-transformer` | Query DTO validation (R4) | present (`package.json`) |
| `@nestjs/typeorm`, `typeorm`, `pg` | Entity/repository | present |
| Postgres 17 for e2e | `docker compose up -d postgres` locally; GitHub Actions `services: postgres` (`postgres:17-alpine`) in CI | compose present; CI workflow not yet written |
| CloudFront / WAF / RDS settings | §3.5 | Terraform, later |

## 6. Testing

Unit (Vitest, `*.spec.ts`, `vitest.config.ts`):

| Spec | Cases | Req |
|---|---|---|
| `product-cursor.spec.ts` | round-trip per sort; `k` is ISO string for `newest`, integer for price; garbage/base64-invalid/unknown `v` → `BadRequestException`; `st`/`s` mismatch → 400 | R1, R4 |
| `product.mapper.spec.ts` | all fields mapped; `null` description/imageUrl emitted (key present); dates ISO with ms | R6 |
| `products.service.spec.ts` | `list` requests `limit+1`, trims and sets `nextCursor`; last page → `nextCursor: null`; correct `ORDER BY`/row-value operator per sort; `get` uses `In(['active','archived'])`; `null` → `NotFoundException` | R1, R2 |
| `products.controller.spec.ts` | delegates to service; `Cache-Control` set from config on 200 | R3 |

E2E (`test/products.e2e-spec.ts`, `vitest.config.e2e.ts`). No extra container tooling: a Vitest `globalSetup` (`test/support/global-setup.ts`) connects to the already-running Postgres 17 (compose locally, `services: postgres` in CI) using `DB_*`, creates a throwaway `flash_e2e_<ts>_<pid>` database, runs migrations + seed, and drops it on teardown, so the dev DB is never touched. The app is bootstrapped with the same global pipes as `main.ts` — extract a `configureApp(app)` helper used by both to avoid drift. Cases:

1. `GET /v1/products` → 200, only `active`, newest first, `Cache-Control` present. (R1, R3)
2. Walk all pages with `limit=2` for each sort → union equals the full active set, no duplicates, including rows with equal `created_at`/`price_amount` (tie-break). (R1, keyset RISKY)
3. `?status=archived` → only archived; `?status=draft` → 400. (R1, R2)
4. `?limit=0`, `?limit=51`, `?sort=foo`, `?utm_source=x` → 400 `ErrorResponse`. (R4)
5. Cursor from `sort=newest` reused with `sort=price_asc` → 400. (R4)
6. `GET /v1/products/{activeId}` → 200; `{archivedId}` → 200 `status: archived`; `{draftId}` → 404; random UUID → 404; `not-a-uuid` → 400. (R2, R4)
7. No response body contains a `stock`/`quantity` key. (R7)
8. With `SWAGGER_ENABLED=true`, `GET /docs-json` contains `listProducts` and `getProduct` operationIds. (R5)

Existing `test/app.e2e-spec.ts` boots `AppModule`, which needs a DB: run it against the same Postgres setup, or delete it together with `AppController`'s hello route.

## 7. Risks & open questions

### 7.1 Risks

| ID | Risk | Impact | Mitigation | Refs |
|---|---|---|---|---|
| RK1 | CDN-cached `priceAmount`/`status` can be up to ~120 s stale (`max-age + s-maxage + stale-while-revalidate`). | Customer charged a price different from the one displayed, or buys an archived product. | Cart/Checkout read `products.price_amount`/`currency`/`status` from the primary at add-to-cart and order placement and reject `archived`. Requirement for the future Cart/Checkout design (not yet written); proposed interface: `ProductsModule` exports `ProductsService.findPurchasableByIds(ids): Promise<Product[]>` (module coupling, chosen over Cart reading `products` directly). Not implemented in this plan. | §1, §1.1, §3.2, §3.4, §3.5 |
| RK2 | Keyset cursor on `created_at`: JS `Date` is ms precision, Postgres `timestamptz` defaults to µs. | Rows skipped or duplicated at page boundaries. | `timestamptz(3)` columns; any precision change bumps cursor `v`. Covered by §6 e2e #2. | §2.1, §3.3, §6 |

### 7.2 Open questions

| ID | Question | Current assumption | Impact if changed | Refs |
|---|---|---|---|---|
| Q1 | Which store currency? | `AUD` | Column default and seed data only. | §3.3 |
| Q2 | Does the storefront need slug URLs? | `slug` is stored and unique but not routable. | Add `GET /v1/products/by-slug/{slug}` with the same `Product` contract. | §3.3, §3.4 |
| Q3 | How to set `Cache-Control`? | `@Res({ passthrough: true })` + `ConfigService` per handler. | Switch to a `CacheControlInterceptor` reading route metadata if more cached modules appear. | §2.1, §4 |
| Q4 | Should archived products be listable? | `?status=archived` is public. | Drop the `status` query param if there's no storefront use (e.g. "discontinued" pages); `GET` by id still returns archived. | §2.1, §2.2 |
