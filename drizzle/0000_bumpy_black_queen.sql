CREATE TYPE "public"."catalog_sync_status" AS ENUM('running', 'success', 'failed');--> statement-breakpoint
CREATE TYPE "public"."shopping_list_status" AS ENUM('active', 'archived');--> statement-breakpoint
CREATE TABLE "postal_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(10) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"postal_code_id" uuid NOT NULL,
	"external_id" varchar(64) NOT NULL,
	"name" varchar(255) NOT NULL,
	"parent_external_id" varchar(64),
	"level" integer DEFAULT 0 NOT NULL,
	"sort_order" integer,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_seen_at" timestamp with time zone,
	"raw_data" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"postal_code_id" uuid NOT NULL,
	"category_id" uuid,
	"external_id" varchar(64) NOT NULL,
	"name" varchar(500) NOT NULL,
	"display_name" varchar(500),
	"brand" varchar(255),
	"slug" varchar(500),
	"thumbnail_url" text,
	"price_cents" integer NOT NULL,
	"unit_price_cents" integer,
	"unit_name" varchar(64),
	"currency" varchar(3) DEFAULT 'EUR' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_seen_at" timestamp with time zone,
	"raw_data" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_price_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"postal_code_id" uuid NOT NULL,
	"price_cents" integer NOT NULL,
	"unit_price_cents" integer,
	"currency" varchar(3) DEFAULT 'EUR' NOT NULL,
	"source" varchar(50) DEFAULT 'sync' NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "catalog_sync_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"postal_code_id" uuid NOT NULL,
	"status" "catalog_sync_status" DEFAULT 'running' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"total_categories" integer DEFAULT 0 NOT NULL,
	"total_products" integer DEFAULT 0 NOT NULL,
	"inserted_products" integer DEFAULT 0 NOT NULL,
	"updated_products" integer DEFAULT 0 NOT NULL,
	"deactivated_products" integer DEFAULT 0 NOT NULL,
	"error_message" text,
	"metadata" jsonb
);
--> statement-breakpoint
CREATE TABLE "shopping_lists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"postal_code_id" uuid,
	"name" varchar(255) NOT NULL,
	"description" text,
	"status" "shopping_list_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shopping_list_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shopping_list_id" uuid NOT NULL,
	"product_id" uuid,
	"name_snapshot" varchar(500) NOT NULL,
	"price_snapshot_cents" integer NOT NULL,
	"current_price_cents" integer,
	"quantity" integer DEFAULT 1 NOT NULL,
	"checked" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_postal_code_id_postal_codes_id_fk" FOREIGN KEY ("postal_code_id") REFERENCES "public"."postal_codes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_postal_code_id_postal_codes_id_fk" FOREIGN KEY ("postal_code_id") REFERENCES "public"."postal_codes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_price_history" ADD CONSTRAINT "product_price_history_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_price_history" ADD CONSTRAINT "product_price_history_postal_code_id_postal_codes_id_fk" FOREIGN KEY ("postal_code_id") REFERENCES "public"."postal_codes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_sync_jobs" ADD CONSTRAINT "catalog_sync_jobs_postal_code_id_postal_codes_id_fk" FOREIGN KEY ("postal_code_id") REFERENCES "public"."postal_codes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shopping_lists" ADD CONSTRAINT "shopping_lists_postal_code_id_postal_codes_id_fk" FOREIGN KEY ("postal_code_id") REFERENCES "public"."postal_codes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shopping_list_items" ADD CONSTRAINT "shopping_list_items_shopping_list_id_shopping_lists_id_fk" FOREIGN KEY ("shopping_list_id") REFERENCES "public"."shopping_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shopping_list_items" ADD CONSTRAINT "shopping_list_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "postal_codes_code_unique_idx" ON "postal_codes" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "categories_postal_code_external_unique_idx" ON "categories" USING btree ("postal_code_id","external_id");--> statement-breakpoint
CREATE INDEX "categories_postal_code_idx" ON "categories" USING btree ("postal_code_id");--> statement-breakpoint
CREATE UNIQUE INDEX "products_postal_code_external_unique_idx" ON "products" USING btree ("postal_code_id","external_id");--> statement-breakpoint
CREATE INDEX "products_postal_code_idx" ON "products" USING btree ("postal_code_id");--> statement-breakpoint
CREATE INDEX "products_category_idx" ON "products" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "products_name_idx" ON "products" USING btree ("name");--> statement-breakpoint
CREATE INDEX "product_price_history_product_recorded_at_idx" ON "product_price_history" USING btree ("product_id","recorded_at");--> statement-breakpoint
CREATE INDEX "product_price_history_postal_code_recorded_at_idx" ON "product_price_history" USING btree ("postal_code_id","recorded_at");--> statement-breakpoint
CREATE INDEX "shopping_lists_postal_code_idx" ON "shopping_lists" USING btree ("postal_code_id");--> statement-breakpoint
CREATE INDEX "shopping_list_items_list_idx" ON "shopping_list_items" USING btree ("shopping_list_id");--> statement-breakpoint
CREATE INDEX "shopping_list_items_product_idx" ON "shopping_list_items" USING btree ("product_id");