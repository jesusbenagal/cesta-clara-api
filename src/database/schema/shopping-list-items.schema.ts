import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { timestamps } from './_helpers';
import { products } from './products.schema';
import { shoppingLists } from './shopping-lists.schema';

export const shoppingListItems = pgTable(
  'shopping_list_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),

    shoppingListId: uuid('shopping_list_id')
      .notNull()
      .references(() => shoppingLists.id, { onDelete: 'cascade' }),

    productId: uuid('product_id').references(() => products.id, {
      onDelete: 'set null',
    }),

    nameSnapshot: varchar('name_snapshot', { length: 500 }).notNull(),
    priceSnapshotCents: integer('price_snapshot_cents').notNull(),
    currentPriceCents: integer('current_price_cents'),
    quantity: integer('quantity').default(1).notNull(),
    checked: boolean('checked').default(false).notNull(),
    sortOrder: integer('sort_order').default(0).notNull(),
    notes: text('notes'),

    ...timestamps,
  },
  (table) => [
    index('shopping_list_items_list_idx').on(table.shoppingListId),
    index('shopping_list_items_product_idx').on(table.productId),
    uniqueIndex('shopping_list_items_list_product_unique_idx').on(
      table.shoppingListId,
      table.productId,
    ),
  ],
);
