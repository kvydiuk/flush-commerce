# Project Structure

NestJS API deployed to AWS Fargate, publishing to SQS, backed by RDS Postgres. Infrastructure is managed with Terraform and CI/CD runs on GitHub Actions.

```
flash-commerce/
├── src/
│   ├── main.ts                    # bootstrap, shutdown hooks, /health
│   ├── app.module.ts
│   ├── config/                    # @nestjs/config + validation of env vars
│   │   ├── configuration.ts
│   │   └── env.validation.ts
│   ├── database/                  # TypeORM/Prisma/Drizzle setup
│   │   ├── database.module.ts
│   │   ├── database.options.ts    # shared DataSourceOptions (app + CLI)
│   │   ├── data-source.ts         # used by the migration CLI
│   │   └── migrations/
│   ├── messaging/                 # SQS wrapper (@aws-sdk/client-sqs)
│   │   ├── sqs.module.ts
│   │   ├── sqs.producer.ts        # sendMessage / sendMessageBatch
│   │   └── messages/              # typed message contracts
│   ├── health/                    # @nestjs/terminus: DB ping (used by ALB/ECS)
│   ├── common/                    # filters, interceptors, logging (pino → CloudWatch)
│   └── modules/
│       ├── orders/
│       │   ├── orders.controller.ts
│       │   ├── orders.service.ts  # write to DB, then publish to SQS
│       │   ├── entities/
│       │   └── dto/
│       └── products/
├── test/                          # e2e (Testcontainers Postgres + LocalStack SQS)
├── docker-compose.yml             # local Postgres + LocalStack
├── Dockerfile                     # multi-stage, non-root user, runs `node dist/main`
├── infra/
│   ├── modules/
│   │   ├── network/               # VPC, public/private subnets, NAT or VPC endpoints
│   │   ├── ecr/
│   │   ├── rds/                   # Postgres in private subnets, SG allowing only ECS
│   │   ├── sqs/                   # queue + DLQ (redrive policy)
│   │   ├── ecs-service/           # cluster, task def, service, ALB, autoscaling
│   │   └── iam/                   # task role (sqs:SendMessage), execution role
│   ├── envs/
│   │   ├── dev/                   # main.tf, backend.tf, terraform.tfvars
│   │   └── prod/
│   └── bootstrap/                 # S3 state bucket, GitHub OIDC provider and role
└── .github/workflows/
    ├── ci.yml                     # PR: lint, typecheck, unit + e2e tests, docker build
    ├── deploy.yml                 # main: build → push to ECR → run migrations → update ECS
    └── terraform.yml              # infra/** changes: fmt, validate, plan on PR, apply on merge
```

## How the pieces connect

- **Credentials:** Store DB credentials in Secrets Manager (use RDS `manage_master_user_password`). Pass them to the container through the task definition's `secrets`. Don't put them in env files.
- **SQS access:** The task role grants `sqs:SendMessage` on the queue ARN. The AWS SDK picks up these credentials automatically, so no access keys are needed. Pass the queue URL as an env var from Terraform outputs.
- **Migrations:** Run them as a one-off ECS task (`aws ecs run-task`) before updating the service. Don't run them on app startup.
- **GitHub → AWS:** Use OIDC to assume an IAM role. Don't store AWS keys in GitHub. Use GitHub environments (`dev`, `prod`) with required reviewers before prod.
- **Who owns what:** Terraform manages the task definition as a template. CI registers new revisions with the image tag, so add `lifecycle { ignore_changes = [task_definition] }` on the ECS service. Otherwise Terraform and CI will fight over the deployed version.
- **Reliable publishing (optional):** If a DB write and its SQS message must both happen, use an outbox table. Write the message to the table in the same transaction, then have a worker publish it to SQS.

## Business logic (MVP scope)

| Feature | What it does | Implementation |
|---|---|---|
| **Catalog** (`products`) | List and get products | Stored in Postgres; responses cached by the CDN. Live stock is served by a separate, uncached endpoint |
| **Inventory** | Reserve stock when an order is placed; release reservations that expire | `SELECT … FOR UPDATE` on the inventory row, then the update, in one short transaction. Stock decisions read from the primary, never a replica |
| **Cart** | Short-lived cart identified by the anonymous JWT | Postgres table with an `expires_at` column |
| **Expiry cleanup** | Release expired reservations and delete expired carts | EventBridge Scheduler runs a one-off ECS task with the cleanup logic from the app code |
| **Checkout / Orders** (`orders`) | Place one order per cart | Unique constraint on `orders.cart_id`; the cart is marked `converted`. Flow is reserve → pay → confirm, releasing stock on failure |
| **Payment** | Mock provider with configurable latency and failure rate | Stub behind a `PaymentProvider` interface. The frontend generates an `Idempotency-Key` and the backend forwards it to the provider (Stripe later) so a retried payment isn't charged twice |
| **Order events** | Publish `OrderPlaced` / `OrderFailed` events | Outbox table; a worker publishes to SQS, and failed messages go to a DLQ |

**Identity:** Guest checkout only. Creating a cart issues an anonymous signed JWT with `cartId` as a claim, so one user can't read or modify another user's cart. `customerId` is nullable so customer accounts (e.g. Cognito) can be added later.

**Rate limiting:** AWS WAF rate-based rules.

**Out of scope:** customer accounts, promotions, tax, shipping rates, multi-store, CMS and an admin UI.
