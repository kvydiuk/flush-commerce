import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateProducts1797987714544 implements MigrationInterface {
  name = 'CreateProducts1797987714544';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."product_status" AS ENUM('draft', 'active', 'archived')`,
    );
    await queryRunner.query(
      `CREATE TABLE "products" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "sku" character varying(64) NOT NULL, "slug" character varying(160) NOT NULL, "name" character varying(200) NOT NULL, "description" text, "price_amount" integer NOT NULL, "currency" character(3) NOT NULL DEFAULT 'AUD', "image_url" character varying(2048), "status" "public"."product_status" NOT NULL DEFAULT 'draft', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_products_slug" UNIQUE ("slug"), CONSTRAINT "UQ_products_sku" UNIQUE ("sku"), CONSTRAINT "CHK_products_currency" CHECK ("currency" ~ '^[A-Z]{3}$'), CONSTRAINT "CHK_products_price_amount" CHECK ("price_amount" >= 0), CONSTRAINT "PK_0806c755e0aca124e67c0cf6d7d" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_products_status_price_amount_id" ON "products"  ("status", "price_amount", "id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_products_status_created_at_id" ON "products"  ("status", "created_at", "id") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_products_status_created_at_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_products_status_price_amount_id"`,
    );
    await queryRunner.query(`DROP TABLE "products"`);
    await queryRunner.query(`DROP TYPE "public"."product_status"`);
  }
}
