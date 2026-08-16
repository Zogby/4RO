import { int, mysqlEnum, mysqlTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/mysql-core";

export * from "./businessSchema";

/**
 * Core user table backing the self-hosted auth flow.
 * Email + passwordHash is the primary login mechanism; openId is a stable
 * internal identifier of the form `local:<email>` used as the JWT subject.
 */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  /** Stable internal identifier of the form `local:<email>`. Used as the JWT subject. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  /** scrypt-based password hash. NULL for users who haven't set a password yet. */
  passwordHash: varchar("passwordHash", { length: 255 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
}, t => [
  uniqueIndex("users_email_unique").on(t.email),
]);

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
