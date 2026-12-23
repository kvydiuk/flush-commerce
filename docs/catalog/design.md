# Catalog (Products) — Design

Implementation steps: [`plan.md`](./plan.md).

## 1. Goal & constraints

Product list and detail endpoints for the storefront, served through the CDN.

- **Cacheable means stale.** Responses are anonymous and deterministic per URL, and may be up to ~120 s old (§4). So they carry **no stock**, and `priceAmount` is **display-only**. Cart and Checkout re-read the price from the DB (RK1).
- **Stock is a separate, uncached call** to Inventory. Two calls per product page is the price of keeping the product cacheable.
- **Money** is integer minor units plus an ISO-4217 currency.
- **Out of scope:**
  - admin/write API (products are seeded)
  - categories, variants, search
  - in-app cache (the CDN is the only cache)
  - image upload (`imageUrl` is a stored URL)
  - Terraform changes (requirements in §4)

## 2. API contract

Public, no auth.

| Operation | Route | Params | Responses |
|---|---|---|---|
| `listProducts` | `GET /v1/products` | `status` ∈ {`active`,`archived`} = `active`; `sort` ∈ {`newest`,`price_asc`,`price_desc`} = `newest`; `page` ≥ 1 = 1; `limit` 1–50 = 20 | 200 `ProductPage`, 400 |
| `getProduct` | `GET /v1/products/{productId}` | `productId` UUID | 200 `Product`, 400, 404 |

**Rules**

- **Unknown query params → 400.** This bounds the CDN cache key space. The CloudFront policy whitelists the same four params.
- **`draft` products → 404.** Draft is never exposed.
- **`archived` products resolve by id**, so links from past orders keep working. Clients use `status` to disable "add to cart".
- **`Cache-Control` on 200s only.** Default `public, max-age=30, s-maxage=60, stale-while-revalidate=30`, configurable. Errors carry no `Cache-Control`, so with a CDN default TTL of 0 a 404 is never cached and a newly published product appears immediately.

### 2.1 Pagination

Offset pagination (`page`, `limit`). The catalog is small, so deep-offset cost doesn't matter, and offset gives page numbers and a `total`. A page past the end returns `items: []`.

`id` is always the final sort key. Without it, rows with the same price or `created_at` have no fixed order, and Postgres may return them in a different order for each `OFFSET`, causing duplicates or gaps across pages.

| `sort` | Order |
|---|---|
| `newest` | `created_at DESC, id DESC` |
| `price_asc` | `price_amount ASC, id ASC` |
| `price_desc` | `price_amount DESC, id DESC` |

Rows published or archived while a user is paging shift later pages by one. That's acceptable for a small, rarely-edited catalog.

If the catalog grows and deep-page performance or page shifting becomes a concern, switch to cursor (keyset) pagination. The same indexes support it. It changes the API contract (`cursor` instead of `page`, no `total`), so add it as a new param or a new version.

### 2.2 Schemas

Nullable fields are always emitted as `null`, never omitted. Errors use Nest's standard `HttpException` body.

```yaml
Product:
  required: [id, sku, slug, name, description, priceAmount, currency, imageUrl, status, createdAt, updatedAt]
  properties:
    id:          { type: string, format: uuid }
    sku:         { type: string, maxLength: 64 }
    slug:        { type: string, maxLength: 160 }
    name:        { type: string, maxLength: 200 }
    description: { type: string, nullable: true }
    priceAmount: { type: integer, minimum: 0 }       # minor units; display-only (RK1)
    currency:    { type: string, pattern: '^[A-Z]{3}$' }
    imageUrl:    { type: string, format: uri, nullable: true }
    status:      { type: string, enum: [active, archived] }
    createdAt:   { type: string, format: date-time }
    updatedAt:   { type: string, format: date-time }
ProductPage:
  required: [items, page, limit, total]
  properties:
    items: { type: array, items: { $ref: Product }, maxItems: 50 }
    page:  { type: integer, minimum: 1 }
    limit: { type: integer, minimum: 1, maximum: 50 }
    total: { type: integer, minimum: 0 }  # matching products for this status
```

### 2.3 Live stock (owned by Inventory)

Requirements for the future Inventory design:

- Uncached: `Cache-Control: no-store` and a CloudFront `CachingDisabled` behaviour.
- If its path is under `/v1/products/*`, that behaviour must be ordered **before** the cached `/v1/products*` one; otherwise stock gets cached.

## 3. Data model

Table `products`:

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | `uuid` | no | `gen_random_uuid()` | PK |
| `sku` | `varchar(64)` | no | — | unique |
| `slug` | `varchar(160)` | no | — | unique; not yet routable (Q2) |
| `name` | `varchar(200)` | no | — | |
| `description` | `text` | yes | — | |
| `price_amount` | `integer` | no | — | minor units, `CHECK >= 0` |
| `currency` | `char(3)` | no | `'AUD'` | `CHECK ~ '^[A-Z]{3}$'`; single currency in MVP |
| `image_url` | `varchar(2048)` | yes | — | |
| `status` | enum `draft`,`active`,`archived` | no | `'draft'` | |
| `created_at` | `timestamptz` | no | `now()` | |
| `updated_at` | `timestamptz` | no | `now()` | |

**Indexes:** `(status, created_at, id)` and `(status, price_amount, id)`, one per sort.

**Lifecycle**

- **No hard deletes.** Products are retired via `archived`, so downstream FKs (`inventory.product_id`, `cart_items.product_id`) can use `ON DELETE RESTRICT`.
- **Live price and name.** These are not snapshotted here. Orders must snapshot `name`, `price_amount` and `currency` onto order lines.

## 4. Infra requirements

| Resource | Requirement |
|---|---|
| CloudFront `/v1/products*` | **Cache key:** query whitelist `status,sort,page,limit`; no cookies; no headers (esp. `Authorization`). **TTL:** min 0, default 0, max 300, so origin `Cache-Control` drives caching. |
| CloudFront stock behaviour | §2.3. |
| AWS WAF | Rate-based rule on the distribution. |
| RDS Postgres | Engine ≥ 13 (`gen_random_uuid()`). |

**Targets:** origin p95 < 50 ms at `limit=50`; CDN hit ratio ≥ 90% during a flash sale. Alarm when `CacheHitRate` < 80% for 5 min.

**Staleness:** edits are visible within `max-age + s-maxage + stale-while-revalidate`, ≤ 120 s with the defaults. For urgent changes, invalidate `/v1/products*`.

## 5. Risks & open questions

| ID | Risk | Mitigation |
|---|---|---|
| RK1 | Cached price or status is up to ~120 s stale → wrong charge, or an archived product gets bought. | Cart and Checkout read price, currency and status from the primary and reject `archived`. Proposed: `ProductsModule` exports `findPurchasableByIds(ids)` instead of Cart querying `products` directly. Belongs to the Cart/Checkout design. |

| ID | Question | Assumption | If changed |
|---|---|---|---|
| Q1 | Store currency? | `AUD` | Column default and seed data only. |
| Q2 | Slug URLs needed? | Stored, unique, not routable. | Add `GET /v1/products/by-slug/{slug}`. |
| Q3 | Should archived products be listable? | `?status=archived` is public. | Drop the param; lookup by id still returns archived. |
