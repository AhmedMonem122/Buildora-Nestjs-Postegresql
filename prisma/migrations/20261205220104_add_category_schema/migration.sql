-- CreateEnum
CREATE TYPE "category_status" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "parent_id" UUID,
    "status" "category_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "categories_parent_id_idx" ON "categories"("parent_id");

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Custom SQL: case-insensitive non-root sibling uniqueness.
-- PostgreSQL treats NULL as distinct, so this does not enforce root uniqueness.
CREATE UNIQUE INDEX "categories_sibling_name_ci"
  ON "categories" ("parent_id", lower("name"));

-- Custom SQL: separate partial unique index for root categories.
CREATE UNIQUE INDEX "categories_root_name_ci"
  ON "categories" (lower("name"))
  WHERE "parent_id" IS NULL;

-- Custom SQL: supplementary safeguard only; longer cycles require application-level detection.
ALTER TABLE "categories"
  ADD CONSTRAINT "categories_no_self_parent"
    CHECK ("id" <> "parent_id");

-- Custom SQL: deterministic ASCII-whitespace and non-empty guards.
ALTER TABLE "categories"
  ADD CONSTRAINT "categories_name_not_empty"
    CHECK (char_length("name") >= 1),
  ADD CONSTRAINT "categories_name_length"
    CHECK (char_length("name") <= 120),
  ADD CONSTRAINT "categories_name_trimmed"
    CHECK ("name" = btrim("name", E' \t\n\r\f' || chr(11)));
