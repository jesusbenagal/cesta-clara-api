import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { timestamps } from './_helpers';
import { categories } from './categories.schema';
import { postalCodes } from './postal-codes.schema';

export const products = pgTable(
  'products',
  {
    id: uuid('id').defaultRandom().primaryKey(),

    postalCodeId: uuid('postal_code_id')
      .notNull()
      .references(() => postalCodes.id, { onDelete: 'cascade' }),

    categoryId: uuid('category_id').references(() => categories.id, {
      onDelete: 'set null',
    }),

    externalId: varchar('external_id', { length: 64 }).notNull(),

    name: varchar('name', { length: 500 }).notNull(),

    displayName: varchar('display_name', { length: 500 }),

    brand: varchar('brand', { length: 255 }),

    slug: varchar('slug', { length: 500 }),

    thumbnailUrl: text('thumbnail_url'),

    priceCents: integer('price_cents').notNull(),

    unitPriceCents: integer('unit_price_cents'),

    unitName: varchar('unit_name', { length: 64 }),

    currency: varchar('currency', { length: 3 }).default('EUR').notNull(),

    isActive: boolean('is_active').default(true).notNull(),

    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),

    rawData: jsonb('raw_data'),

    ...timestamps,
  },
  (table) => [
    uniqueIndex('products_postal_code_external_unique_idx').on(
      table.postalCodeId,
      table.externalId,
    ),

    index('products_postal_code_idx').on(table.postalCodeId),

    index('products_category_idx').on(table.categoryId),

    index('products_name_idx').on(table.name),
  ],
);
