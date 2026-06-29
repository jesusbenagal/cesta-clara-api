import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  uniqueIndex,
  uuid,
  varchar,
  timestamp,
} from 'drizzle-orm/pg-core';

import { timestamps } from './_helpers';
import { postalCodes } from './postal-codes.schema';

export const categories = pgTable(
  'categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),

    postalCodeId: uuid('postal_code_id')
      .notNull()
      .references(() => postalCodes.id, { onDelete: 'cascade' }),

    externalId: varchar('external_id', { length: 64 }).notNull(),

    name: varchar('name', { length: 255 }).notNull(),

    parentExternalId: varchar('parent_external_id', { length: 64 }),

    level: integer('level').default(0).notNull(),

    sortOrder: integer('sort_order'),

    isActive: boolean('is_active').default(true).notNull(),

    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),

    rawData: jsonb('raw_data'),

    ...timestamps,
  },
  (table) => [
    uniqueIndex('categories_postal_code_external_unique_idx').on(
      table.postalCodeId,
      table.externalId,
    ),

    index('categories_postal_code_idx').on(table.postalCodeId),
  ],
);
