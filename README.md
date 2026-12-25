# flash-commerce

Flash-sale e-commerce API built with NestJS, backed by Postgres (TypeORM), publishing order events to SQS. Targets AWS Fargate + RDS, with infra in Terraform and CI/CD on GitHub Actions.

See [docs/design.md](docs/design.md) for architecture, MVP scope and how the pieces connect.

## Stack

NestJS · TypeORM · Postgres · SQS · Vitest · oxlint · pnpm · Node 24 (`.nvmrc`)

## Getting started

```bash
cp .env.example .env
docker compose up -d postgres
pnpm install
pnpm build && pnpm migration:run && pnpm seed
pnpm start:dev
```

API: http://localhost:3000 · Swagger: http://localhost:3000/docs (when `SWAGGER_ENABLED=true`)

Run the production image locally: `docker compose --profile app up --build`

## Scripts

| Command | Purpose |
|---|---|
| `pnpm start:dev` | Run with watch mode |
| `pnpm build` / `pnpm start:prod` | Build and run `dist/main` |
| `pnpm lint` / `pnpm format` / `pnpm format:check` | oxlint / prettier (write / check only) |
| `pnpm test` / `pnpm test:e2e` / `pnpm test:cov` | Unit, e2e, coverage |
| `pnpm migration:generate <path>` | Generate migration from entity changes |
| `pnpm migration:run` / `migration:revert` / `migration:show` | Manage migrations (against `dist`, build first) |
| `pnpm seed` | Seed the database |

## Status

Work in progress. Implemented: catalog (`products`), health, config, DB/migrations, CI (GitHub Actions: lint, unit, build, e2e against Postgres). Planned: cart, inventory reservations, checkout/orders, mock payments, SQS outbox, Terraform infra.
