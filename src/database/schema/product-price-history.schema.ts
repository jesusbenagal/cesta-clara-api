import {
  index,
  integer,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { postalCodes } from './postal-codes.schema';
import { products } from './products.schema';

export const productPriceHistory = pgTable(
  'product_price_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),

    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),

    postalCodeId: uuid('postal_code_id')
      .notNull()
      .references(() => postalCodes.id, { onDelete: 'cascade' }),

    priceCents: integer('price_cents').notNull(),

    unitPriceCents: integer('unit_price_cents'),

    currency: varchar('currency', { length: 3 }).default('EUR').notNull(),

    source: varchar('source', { length: 50 }).default('sync').notNull(),

    recordedAt: timestamp('recorded_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('product_price_history_product_recorded_at_idx').on(
      table.productId,
      table.recordedAt,
    ),

    index('product_price_history_postal_code_recorded_at_idx').on(
      table.postalCodeId,
      table.recordedAt,
    ),
  ],
);
