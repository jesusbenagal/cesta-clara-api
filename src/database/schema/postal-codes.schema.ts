import {
  boolean,
  pgTable,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { timestamps } from './_helpers';

export const postalCodes = pgTable(
  'postal_codes',
  {
    id: uuid('id').defaultRandom().primaryKey(),

    code: varchar('code', { length: 10 }).notNull(),

    isActive: boolean('is_active').default(true).notNull(),

    ...timestamps,
  },
  (table) => [uniqueIndex('postal_codes_code_unique_idx').on(table.code)],
);
