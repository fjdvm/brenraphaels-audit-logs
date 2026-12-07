import { pgTable, text, timestamp, uuid, jsonb, uniqueIndex, integer, primaryKey } from 'drizzle-orm/pg-core';
export const events = pgTable('audit_events', {
  id: uuid().primaryKey(), source: text().notNull(), action: text().notNull(), outcome: text().notNull(),
  actor_type: text().notNull(), actor_id: text().notNull(), actor_display_name: text().notNull(),
  target_type: text().notNull(), target_id: text().notNull(), target_display_name: text().notNull(),
  subject_type: text(), subject_id: text(), subject_display_name: text(),
  description: text().notNull(), customer_description: text(),
  occurred_at: timestamp({ withTimezone: true }).notNull(),
  recorded_at: timestamp({ withTimezone: true }).defaultNow().notNull(),
  ip_address: text(), user_agent: text(),
  module: text(), request_id: text(), idempotency_key: text(),
  metadata: jsonb().$type<Record<string, unknown>>(),
}, table => [uniqueIndex('audit_events_source_idempotency_key').on(table.source, table.idempotency_key)]);
export const keys = pgTable('api_keys', {
  hash: text().primaryKey(), scope: text().notNull(), revoked_at: timestamp({ withTimezone: true }),
});
export const archives = pgTable('retention_archives', {
  id: uuid().primaryKey(), before: timestamp({ withTimezone: true }).notNull(), recorded_through: timestamp({ withTimezone: true }).notNull(),
  event_count: integer().notNull(), requested_by_id: text().notNull(), requested_by_name: text().notNull(),
  completed_at: timestamp({ withTimezone: true }).defaultNow().notNull(),
});
export const runs = pgTable('retention_runs', {
  cycle_end: timestamp({ withTimezone: true }).notNull(), stage: text().$type<'notice_7d' | 'notice_3d' | 'purge'>().notNull(),
  claimed_at: timestamp({ withTimezone: true }).notNull(), completed_at: timestamp({ withTimezone: true }), deleted_count: integer(),
}, table => [primaryKey({ columns: [table.cycle_end, table.stage] })]);
