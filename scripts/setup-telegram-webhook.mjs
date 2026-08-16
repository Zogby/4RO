#!/usr/bin/env node
// Register the Telegram webhook + bot commands.
//
// Usage:
//   TELEGRAM_BOT_TOKEN=... \
//   TELEGRAM_WEBHOOK_SECRET=... \
//   PUBLIC_URL=https://your-app.onrender.com \
//   node scripts/setup-telegram-webhook.mjs
//
// What it does:
//   1. Calls setWebhook so Telegram posts updates to https://PUBLIC_URL/api/telegram/webhook
//      with the X-Telegram-Bot-Api-Secret-Token header = TELEGRAM_WEBHOOK_SECRET.
//   2. Calls setMyCommands so users see /menu /verify /help /cancel etc. in the bot UI.
//   3. Calls getWebhookInfo to verify the registration.
//
// Re-run this script every time you change PUBLIC_URL or redeploy to a new domain.

const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
const publicUrl = process.env.PUBLIC_URL;

if (!token || !secret || !publicUrl) {
  console.error("TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, and PUBLIC_URL are all required");
  console.error("Example:");
  console.error("  TELEGRAM_BOT_TOKEN=123:abc TELEGRAM_WEBHOOK_SECRET=xyz PUBLIC_URL=https://app.onrender.com node scripts/setup-telegram-webhook.mjs");
  process.exit(1);
}

const apiUrl = `https://api.telegram.org/bot${token}`;
const webhookUrl = `${publicUrl.replace(/\/+$/, "")}/api/telegram/webhook`;

const commands = [
  { command: "start", description: "ابدأ / القائمة الرئيسية" },
  { command: "menu", description: "افتح القائمة الرئيسية" },
  { command: "cancel", description: "ألغِ الخطوة الحالية" },
  { command: "verify", description: "ربط حسابك كمشرف" },
  { command: "link", description: "ربط عبر كود من لوحة الإدارة (مثال: /link 123456)" },
  { command: "admins", description: "عرض أرقام المشرفين (للمالك فقط)" },
  { command: "admin_add", description: "أضف رقم مشرف (مثال: /admin_add 0991234567)" },
  { command: "admin_remove", description: "احذف رقم مشرف (مثال: /admin_remove 0991234567)" },
  { command: "critical", description: "أجهزة RO تحتاج متابعة عاجلة" },
  { command: "filter", description: "ابحث عن جهاز بالهاتف أو QR (مثال: /filter 0991234567)" },
  { command: "approve", description: "اعتمد صيانة (مثال: /approve MNT-abc123)" },
  { command: "payment", description: "سجّل دفعة (مثال: /payment INV-123 USD 50)" },
  { command: "purchase", description: "سجّل استلام شراء (مثال: /purchase 5 2|15000 0)" },
  { command: "reset", description: "تأكيد إعادة ضبط البيانات (مثال: /reset 654321)" },
  { command: "help", description: "عرض المساعدة" },
];

async function callTelegram(method, body) {
  const resp = await fetch(`${apiUrl}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await resp.json();
  if (!data.ok) {
    throw new Error(`Telegram ${method} failed: ${JSON.stringify(data)}`);
  }
  return data.result;
}

async function main() {
  console.log(`Setting webhook to: ${webhookUrl}`);
  await callTelegram("setWebhook", {
    url: webhookUrl,
    secret_token: secret,
    drop_pending_updates: false,
    allowed_updates: ["message", "callback_query", "chat_member"],
  });
  console.log("✓ Webhook registered");

  console.log("Setting bot commands...");
  await callTelegram("setMyCommands", { commands });
  console.log(`✓ Set ${commands.length} commands`);

  console.log("Verifying webhook...");
  const info = await callTelegram("getWebhookInfo", {});
  console.log("Webhook info:", JSON.stringify(info, null, 2));

  if (info.last_error_message) {
    console.warn(`⚠️  Telegram reports last error: ${info.last_error_message} at ${info.last_error_date}`);
  } else {
    console.log("✓ No recent errors.");
  }
}

main().catch(err => {
  console.error(err.message);
  process.exit(1);
});
