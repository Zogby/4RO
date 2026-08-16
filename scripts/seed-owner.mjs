#!/usr/bin/env node
// Seed an owner user directly into the database.
//
// Usage:
//   DATABASE_URL=mysql://user:pass@host:3306/db \
//   OWNER_NAME="صاحب المحل" \
//   OWNER_EMAIL=owner@example.com \
//   OWNER_PASSWORD='strong-password' \
//   node scripts/seed-owner.mjs
//
// This is useful when:
//   - You don't want to use the /register page on first deploy
//   - You already have OAuth-only users and want to add a password for one
//   - You want to reset the owner password (the script upserts)

import mysql from "mysql2/promise";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}

const name = process.env.OWNER_NAME || "المالك";
const email = (process.env.OWNER_EMAIL || "").toLowerCase().trim();
const password = process.env.OWNER_PASSWORD || "";

if (!email || !password) {
  console.error("OWNER_EMAIL and OWNER_PASSWORD are required");
  process.exit(1);
}
if (password.length < 6) {
  console.error("OWNER_PASSWORD must be at least 6 characters");
  process.exit(1);
}

// scrypt-based password hash (matches server/_core/password.ts).
import { randomBytes, scryptSync } from "node:crypto";
const KEY_LEN = 64;
const SALT_LEN = 16;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 };

function hashPassword(plaintext) {
  const salt = randomBytes(SALT_LEN);
  const hash = scryptSync(plaintext, salt, KEY_LEN, SCRYPT_PARAMS);
  return `scrypt$${SCRYPT_PARAMS.N}$${SCRYPT_PARAMS.r}$${SCRYPT_PARAMS.p}$${salt.toString("hex")}$${hash.toString("hex")}`;
}

const openId = `local:${email}`;

async function main() {
  const conn = await mysql.createConnection(url);

  // Make sure the passwordHash column exists (idempotent).
  const [cols] = await conn.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'passwordHash'`
  );
  if (cols.length === 0) {
    console.log("Adding passwordHash column...");
    await conn.query(`ALTER TABLE \`users\` ADD \`passwordHash\` varchar(255)`);
  }

  // Make sure the email unique index exists (idempotent).
  const [idx] = await conn.query(
    `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND INDEX_NAME = 'users_email_unique'`
  );
  if (idx.length === 0) {
    console.log("Adding users_email_unique index...");
    await conn.query(`CREATE UNIQUE INDEX \`users_email_unique\` ON \`users\` (\`email\`)`);
  }

  const passwordHash = hashPassword(password);

  // Upsert by email.
  const [existing] = await conn.query(
    `SELECT id, role FROM \`users\` WHERE \`email\` = ? LIMIT 1`,
    [email]
  );

  if (existing.length === 0) {
    // Insert new owner.
    await conn.query(
      `INSERT INTO \`users\` (\`openId\`, \`name\`, \`email\`, \`passwordHash\`, \`loginMethod\`, \`role\`, \`lastSignedIn\`) VALUES (?, ?, ?, ?, 'password', 'admin', NOW())`,
      [openId, name, email, passwordHash]
    );
    console.log(`✓ Created owner user: ${email} (role=admin)`);
  } else {
    // Update password + ensure admin role.
    await conn.query(
      `UPDATE \`users\` SET \`passwordHash\` = ?, \`name\` = ?, \`role\` = 'admin', \`openId\` = ? WHERE \`email\` = ?`,
      [passwordHash, name, openId, email]
    );
    console.log(`✓ Updated owner user: ${email} (role=admin)`);
  }

  await conn.end();
  console.log("Done.");
}

main().catch(err => {
  console.error("Failed:", err);
  process.exit(1);
});
