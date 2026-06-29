import {
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

import { postalCodes } from './postal-codes.schema';

export const catalogSyncStatus = pgEnum('catalog_sync_status', [
  'running',
  'success',
  'failed',
]);

export const catalogSyncJobs = pgTable('catalog_sync_jobs', {
  id: uuid('id').defaultRandom().primaryKey(),

  postalCodeId: uuid('postal_code_id')
    .notNull()
    .references(() => postalCodes.id, { onDelete: 'cascade' }),

  status: catalogSyncStatus('status').default('running').notNull(),

  startedAt: timestamp('started_at', { withTimezone: true })
    .defaultNow()
    .notNull(),

  finishedAt: timestamp('finished_at', { withTimezone: true }),

  totalCategories: integer('total_categories').default(0).notNull(),

  totalProducts: integer('total_products').default(0).notNull(),

  insertedProducts: integer('inserted_products').default(0).notNull(),

  updatedProducts: integer('updated_products').default(0).notNull(),

  deactivatedProducts: integer('deactivated_products').default(0).notNull(),

  errorMessage: text('error_message'),

  metadata: jsonb('metadata'),
});
