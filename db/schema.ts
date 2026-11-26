import { index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const categories = pgTable('categories', {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull().unique(),
});

export const products = pgTable('products', {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  description: text().notNull(),
  categoryId: uuid('category_id').references(() => categories.id, { onDelete: 'set null' }),
  photo: text(),
  price: integer().notNull(),
  stock: integer().notNull(),
  active: integer().notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const settings = pgTable('settings', {
  key: text().primaryKey(),
  value: text().notNull(),
});

export const orders = pgTable('orders', {
  id: uuid().primaryKey(),
  number: text().notNull().unique(),
  guest: text().notNull(),
  customerId: text('customer_id'),
  buyer: text().notNull(),
  contact: text().notNull(),
  productId: uuid('product_id').notNull().references(() => products.id),
  productName: text('product_name').notNull(),
  price: integer().notNull(),
  quantity: integer().notNull(),
  status: text().notNull().default('awaiting_proof'),
  qr: text().notNull(),
  proof: text(),
  note: text(),
  reference: text('payment_reference').unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (order) => [index('orders_guest_idx').on(order.guest), index('orders_customer_idx').on(order.customerId)]);

export const threads = pgTable('threads', {
  id: text().primaryKey(),
  buyer: text().notNull(),
  status: text().notNull().default('bot'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const messages = pgTable('messages', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  threadId: text('thread_id').notNull().references(() => threads.id),
  sender: text().notNull(),
  body: text().notNull(),
  attachment: text(),
  filename: text(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (message) => [index('messages_thread_idx').on(message.threadId, message.id)]);
