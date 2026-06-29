import {
  index,
  pgEnum,
  pgTable,
  text,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { timestamps } from './_helpers';
import { postalCodes } from './postal-codes.schema';

export const shoppingListStatus = pgEnum('shopping_list_status', [
  'active',
  'archived',
]);

export const shoppingLists = pgTable(
  'shopping_lists',
  {
    id: uuid('id').defaultRandom().primaryKey(),

    postalCodeId: uuid('postal_code_id').references(() => postalCodes.id, {
      onDelete: 'set null',
    }),

    name: varchar('name', { length: 255 }).notNull(),

    description: text('description'),

    status: shoppingListStatus('status').default('active').notNull(),

    ...timestamps,
  },
  (table) => [index('shopping_lists_postal_code_idx').on(table.postalCodeId)],
);
