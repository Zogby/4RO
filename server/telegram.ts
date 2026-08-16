import { createHash, randomInt } from "node:crypto";
import { and, desc, eq, inArray, like, or } from "drizzle-orm";
import { appSettings, auditLogs, customerLocations, customers, deviceComponents, devices, files, inventoryUnits, invoiceItems, invoices, maintenanceItems, maintenanceJobs, notifications, payments, products, telegramConversations, telegramLinks, users } from "../drizzle/schema";
import { addMaintenanceItem, createDevice, createMaintenanceDraft, createCustomer, getDashboardSummary, getRoHealthThresholds, getSetting, listRoHealthDevices, normalizePhone, saveTelegramMaintenanceLocation, updateMaintenanceLabor, writeAudit } from "./business/core";
import { createProduct, listInventoryProducts } from "./business/inventory";
import { createAppointment, listAppointments } from "./business/appointments";
import { approveMaintenance } from "./business/core";
import { financeOverview, recordExpense, recordPayment } from "./business/finance";
import { receiveSimplePurchase } from "./business/inventory";
import { createIndustrialProject, listIndustrialProjects } from "./business/projects";
import { reportsOverview } from "./business/reports";
import { scanOperationalNotifications } from "./business/notifications";
import { resetBusinessData } from "./business/adminTools";
import { uploadBusinessFile } from "./business/files";
import { daysUntilReplacement, membraneRejectionRate, roHealthStatus, tdsPerformanceDiagnosis } from "./business/roHealth";
import { getDb } from "./db";
import { storageGetSignedUrl } from "./storage";

type TelegramUpdate = { update_id: number; message?: { message_id: number; text?: string; contact?: { phone_number: string; user_id?: number | string }; location?: { latitude: number; longitude: number }; photo?: Array<{ file_id: string; file_size?: number }>; document?: { file_id: string; file_name?: string; mime_type?: string; file_size?: number }; chat: { id: number | string; type: string }; from?: { id: number | string; first_name?: string } }; callback_query?: { id: string; data?: string; message?: { chat: { id: number | string }; message_id: number }; from: { id: number | string } } };
type Conversation = { state: string; context: Record<string, unknown> };
type TelegramKeyboard = { inline_keyboard?: Array<Array<{ text: string; callback_data?: string; url?: string; web_app?: { url: string } }>>; keyboard?: Array<Array<{ text: string; request_contact?: boolean; request_location?: boolean }>>; one_time_keyboard?: boolean; resize_keyboard?: boolean; remove_keyboard?: boolean };
export type TelegramWebhookOutcome = { reply_markup?: TelegramKeyboard };

const BOT_TOKEN = () => process.env.TELEGRAM_BOT_TOKEN;
const TELEGRAM_FILE_LIMIT = 5 * 1024 * 1024;

export function classifyTelegramMaintenanceAttachment(message: Pick<NonNullable<TelegramUpdate["message"]>, "location" | "photo" | "document">) {
  if (message.location) return "location" as const;
  if (message.photo?.length) return "photo" as const;
  if (message.document?.mime_type === "application/pdf") return "pdf" as const;
  if (message.document) return "unsupported" as const;
  return "none" as const;
}
const webhookSecret = () => process.env.TELEGRAM_WEBHOOK_SECRET;
const ADMIN_PHONE_KEY = "business.telegram.adminPhones";
const ADMIN_ID_KEY = "business.telegram.adminIds";
const RESET_REQUEST_KEY = "business.reset.pending";
const MINI_APP_URL = () => process.env.TELEGRAM_MINI_APP_URL ?? "";
const FULL_DASHBOARD_URL = () => process.env.TELEGRAM_FULL_DASHBOARD_URL ?? "";
export function buildMenu(): TelegramKeyboard {
  const miniAppUrl = MINI_APP_URL();
  const dashboardUrl = FULL_DASHBOARD_URL();
  const rows: NonNullable<TelegramKeyboard["inline_keyboard"]> = [
    [{ text: "📊 ملخص اليوم", callback_data: "dashboard" }, { text: "👤 زبون جديد", callback_data: "customer.create" }],
    [{ text: "🔎 بحث عن زبون", callback_data: "customer.search" }, { text: "🔧 صيانة سريعة", callback_data: "maintenance.create" }],
    [{ text: "📅 المواعيد", callback_data: "appointments" }, { text: "➕ موعد جديد", callback_data: "appointment.create" }],
    [{ text: "📦 المخزون", callback_data: "inventory" }, { text: "📥 استلام شراء", callback_data: "inventory.purchase" }],
    [{ text: "➕ صنف جديد", callback_data: "inventory.product.create" }],
    [{ text: "💰 الحسابات", callback_data: "finance" }, { text: "💳 تسجيل دفعة", callback_data: "payment.start" }],
    [{ text: "💸 تسجيل مصروف", callback_data: "expense.create" }],
    [{ text: "📜 فواتير زبون", callback_data: "invoices.search" }],
    [{ text: "🏭 المشاريع", callback_data: "projects" }, { text: "💧 حالة فلتر RO", callback_data: "filter.search" }],
    [{ text: "➕ مشروع صناعي", callback_data: "project.create" }],
    [{ text: "📊 تقرير تشغيلي", callback_data: "reports.summary" }],
    [{ text: "⚠️ أجهزة RO تحتاج متابعة", callback_data: "filter.alerts" }],
  ];
  if (miniAppUrl) rows.push([{ text: "🖥 اللوحة المصغّرة الآمنة", web_app: { url: miniAppUrl } }]);
  if (dashboardUrl) rows.push([{ text: "🌐 فتح لوحة الإدارة الكاملة", web_app: { url: dashboardUrl } }]);
  rows.push([{ text: "🔔 فحص التنبيهات", callback_data: "notifications" }, { text: "❔ مساعدة", callback_data: "help" }]);
  return { inline_keyboard: rows };
}
export const MENU: TelegramKeyboard = buildMenu();
const ADMIN_CONTACT_REQUEST: TelegramKeyboard = { keyboard: [[{ text: "🔐 ربط كمسؤول", request_contact: true }]], one_time_keyboard: true, resize_keyboard: true };
const BACK_TO_MENU: TelegramKeyboard = { inline_keyboard: [[{ text: "🏠 القائمة الرئيسية", callback_data: "menu" }]] };
const REMOVE_REPLY_KEYBOARD: TelegramKeyboard = { remove_keyboard: true };

export function invoiceDetailActions(customerId: number): TelegramKeyboard {
  return { inline_keyboard: [[{ text: "⬅️ العودة إلى فواتير الزبون", callback_data: `invoices.customer.${customerId}` }]] };
}

export function customerSearchResultActions(rows: Array<{ id: number; name: string; phoneNormalized: string }>): TelegramKeyboard {
  return { inline_keyboard: [...rows.slice(0, 10).map(customer => [{ text: `👤 ${customer.name} · ${customer.phoneNormalized}`, callback_data: `customer.select.${customer.id}` }]), [{ text: "🏠 القائمة الرئيسية", callback_data: "menu" }]] };
}

export function customerActions(customerId: number, whatsAppUrl?: string): TelegramKeyboard {
  return {
    inline_keyboard: [
      [{ text: "🆕 بيع / تركيب فلتر RO", callback_data: `customer.sell.${customerId}` }, { text: "🔧 صيانة فلتر", callback_data: `maintenance.customer.${customerId}` }],
      [{ text: "✅ حفظ كزبون فقط", callback_data: "customer.only" }],
      ...(whatsAppUrl ? [[{ text: "💬 فتح واتساب بالقالب", url: whatsAppUrl }]] : []),
      [{ text: "➕ زبون جديد", callback_data: "customer.create" }, { text: "🏠 القائمة", callback_data: "menu" }],
    ],
  };
}

export function roSaleFollowUpActions(): TelegramKeyboard {
  return { inline_keyboard: [[{ text: "🗓️ بعد شهر", callback_data: "sale.ro.followup.1" }, { text: "🗓️ بعد 3 أشهر", callback_data: "sale.ro.followup.3" }], [{ text: "🗓️ بعد 6 أشهر", callback_data: "sale.ro.followup.6" }, { text: "🗓️ بعد سنة", callback_data: "sale.ro.followup.12" }], [{ text: "⏭ بدون موعد متابعة", callback_data: "sale.ro.followup.0" }], [{ text: "✖️ إلغاء", callback_data: "menu" }]] };
}

export function roSaleSpecsActions(): TelegramKeyboard {
  return { inline_keyboard: [[{ text: "⏭ تخطي المواصفات", callback_data: "sale.ro.specs.skip" }], [{ text: "✖️ إلغاء", callback_data: "menu" }]] };
}

export function roSaleStockActions(): TelegramKeyboard {
  return { inline_keyboard: [[{ text: "📦 اختيار فلتر من المخزون", callback_data: "sale.ro.stock.search" }], [{ text: "✍️ بند بيع يدوي — بلا خصم مخزون", callback_data: "sale.ro.stock.manual" }], [{ text: "✖️ إلغاء", callback_data: "menu" }]] };
}

export function roSaleInstallationFeeActions(): TelegramKeyboard {
  return { keyboard: [[{ text: "⏭ تركيب مجاني — 0 | 0" }]], one_time_keyboard: true, resize_keyboard: true };
}

export function roSalePricingActions(context: Record<string, unknown>): TelegramKeyboard {
  const usd = typeof context.saleUsd === "number" ? context.saleUsd : undefined;
  const syp = typeof context.saleSyp === "number" ? context.saleSyp : undefined;
  return { inline_keyboard: [
    [{ text: usd === undefined ? "💵 سعر بالدولار USD" : `💵 USD: ${usd}`, callback_data: "sale.ro.price.USD" }, { text: syp === undefined ? "🇸🇾 سعر بالليرة SYP" : `🇸🇾 SYP: ${syp}`, callback_data: "sale.ro.price.SYP" }],
    [{ text: "✅ متابعة لاختيار الفلتر", callback_data: "sale.ro.price.done" }],
    [{ text: "✖️ إلغاء", callback_data: "menu" }],
  ] };
}

export function roSaleInstallationCurrencyActions(context: Record<string, unknown>): TelegramKeyboard {
  const usd = typeof context.installationUsd === "number" ? context.installationUsd : undefined;
  const syp = typeof context.installationSyp === "number" ? context.installationSyp : undefined;
  return { inline_keyboard: [
    [{ text: usd === undefined ? "💵 أجور بالدولار USD" : `💵 USD: ${usd}`, callback_data: "sale.ro.installation.USD" }, { text: syp === undefined ? "🇸🇾 أجور بالليرة SYP" : `🇸🇾 SYP: ${syp}`, callback_data: "sale.ro.installation.SYP" }],
    [{ text: "🆓 تركيب مجاني", callback_data: "sale.ro.installation.free" }, { text: "✅ متابعة لفترة المتابعة", callback_data: "sale.ro.installation.done" }],
    [{ text: "✖️ إلغاء", callback_data: "menu" }],
  ] };
}

export function roSaleNotesActions(): TelegramKeyboard {
  return { keyboard: [[{ text: "⏭ تخطي الوصف الفني" }]], one_time_keyboard: true, resize_keyboard: true };
}

export function parseTelegramCurrencyPair(text: string) {
  const [usdRaw, sypRaw] = text.replace("⏭ تركيب مجاني —", "").split("|").map(value => value.trim());
  const usd = Number(usdRaw || 0); const syp = Number(sypRaw || 0);
  if (!Number.isFinite(usd) || usd < 0 || !Number.isFinite(syp) || syp < 0) return null;
  return { usd, syp };
}

export function appointmentDescriptionActions(): TelegramKeyboard {
  return { keyboard: [[{ text: "⏭ بدون وصف" }]], one_time_keyboard: true, resize_keyboard: true };
}

export function parseTelegramAppointmentDateTime(text: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(text.trim());
  if (!match) return null;
  const year = Number(match[1]); const month = Number(match[2]); const day = Number(match[3]); const hours = Number(match[4] ?? 9); const minutes = Number(match[5] ?? 0);
  const value = new Date(year, month - 1, day, hours, minutes, 0, 0);
  return value.getFullYear() === year && value.getMonth() === month - 1 && value.getDate() === day && value.getHours() === hours && value.getMinutes() === minutes ? value : null;
}

export function parseTelegramPurchaseDetails(text: string) {
  const [quantityRaw, costUsdRaw, costSypRaw] = text.split("|").map(part => part.trim());
  const quantity = Number(quantityRaw); const unitCostUsd = Number(costUsdRaw || 0); const unitCostSyp = Number(costSypRaw || 0);
  if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitCostUsd) || unitCostUsd < 0 || !Number.isFinite(unitCostSyp) || unitCostSyp < 0) return null;
  return { quantity, unitCostUsd, unitCostSyp };
}

export function parseTelegramProjectSpecs(text: string) {
  const [waterSource, outputRaw, hoursRaw, quotedUsdRaw, quotedSypRaw] = text.split("|").map(part => part.trim());
  const parseOptional = (value: string) => value ? Number(value) : undefined;
  const targetOutputPerHour = parseOptional(outputRaw); const operatingHoursPerDay = parseOptional(hoursRaw); const quotedUsd = parseOptional(quotedUsdRaw); const quotedSyp = parseOptional(quotedSypRaw);
  if ([targetOutputPerHour, operatingHoursPerDay, quotedUsd, quotedSyp].some(value => value !== undefined && (!Number.isFinite(value) || value < 0))) return null;
  return { waterSource: waterSource || undefined, targetOutputPerHour, operatingHoursPerDay, quotedUsd, quotedSyp };
}

export function productNameSkipActions(): TelegramKeyboard {
  return { keyboard: [[{ text: "⏭ تخطي الاسم" }]], one_time_keyboard: true, resize_keyboard: true };
}

export function parseTelegramProductDetails(text: string) {
  const [saleUsdRaw, saleSypRaw, costUsdRaw, costSypRaw, replacementMonthsRaw] = text.split("|").map(part => part.trim());
  const salePriceUsd = Number(saleUsdRaw || 0); const salePriceSyp = Number(saleSypRaw || 0); const purchaseCostUsd = Number(costUsdRaw || 0); const purchaseCostSyp = Number(costSypRaw || 0); const replacementMonths = replacementMonthsRaw ? Number(replacementMonthsRaw) : undefined;
  if (![salePriceUsd, salePriceSyp, purchaseCostUsd, purchaseCostSyp].every(value => Number.isFinite(value) && value >= 0) || (replacementMonths !== undefined && (!Number.isInteger(replacementMonths) || replacementMonths <= 0))) return null;
  return { salePriceUsd, salePriceSyp, purchaseCostUsd, purchaseCostSyp, replacementMonths };
}

export function parseRoSaleSpecs(text: string) {
  const [displayName, brand, model, capacityRaw, serialNumber] = text.split("|").map(part => part.trim());
  const capacityGpd = capacityRaw ? Number(capacityRaw) : undefined;
  return { displayName: displayName || undefined, brand: brand || undefined, model: model || undefined, capacityGpd: Number.isFinite(capacityGpd) && capacityGpd && capacityGpd > 0 ? capacityGpd : undefined, serialNumber: serialNumber || undefined };
}

async function customerActionsWithWhatsApp(customer: { id: number; name: string; phoneNormalized: string }) {
  const setting = await getSetting("business.whatsapp"); const value = setting?.value && typeof setting.value === "object" ? setting.value as { enabled?: boolean; templates?: { reminder?: string } } : undefined;
  if (!value?.enabled) return customerActions(customer.id);
  const template = value.templates?.reminder || "مرحباً {name}";
  const text = template.replace(/\{(name|date|invoice)\}/g, (_match, key: string) => key === "name" ? customer.name : key === "date" ? "قريباً" : "");
  return customerActions(customer.id, `https://wa.me/${customer.phoneNormalized.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`);
}

function maintenancePlaceActions(): TelegramKeyboard {
  return {
    inline_keyboard: [
      [{ text: "🏠 زيارة منزلية", callback_data: "maintenance.place.home" }, { text: "🏪 داخل المحل", callback_data: "maintenance.place.shop" }],
      [{ text: "✖️ إلغاء", callback_data: "menu" }],
    ],
  };
}

export function paymentCurrencyActions(): TelegramKeyboard {
  return {
    inline_keyboard: [
      [{ text: "💵 دولار USD", callback_data: "payment.currency.USD" }, { text: "🇸🇾 ليرة SYP", callback_data: "payment.currency.SYP" }],
      [{ text: "✖️ إلغاء", callback_data: "menu" }],
    ],
  };
}

export function expenseCurrencyActions(): TelegramKeyboard {
  return { inline_keyboard: [[{ text: "💵 دولار USD", callback_data: "expense.currency.USD" }, { text: "🇸🇾 ليرة SYP", callback_data: "expense.currency.SYP" }], [{ text: "✖️ إلغاء", callback_data: "menu" }]] };
}

export function expenseCategorySkipActions(): TelegramKeyboard {
  return { keyboard: [[{ text: "⏭ بند مخصص" }]], one_time_keyboard: true, resize_keyboard: true };
}

export function expenseDescriptionSkipActions(): TelegramKeyboard {
  return { keyboard: [[{ text: "⏭ بدون وصف" }]], one_time_keyboard: true, resize_keyboard: true };
}

export function maintenanceActions(): TelegramKeyboard {
  return {
    inline_keyboard: [
      [{ text: "💵 أجور معاينة / إصلاح", callback_data: "maintenance.labor" }, { text: "🧰 إضافة قطعة", callback_data: "maintenance.part" }],
      [{ text: "🧾 ملخص الفاتورة", callback_data: "maintenance.summary" }, { text: "✅ اعتماد نهائي", callback_data: "maintenance.approve" }],
      [{ text: "📎 الموقع والمرفقات", callback_data: "maintenance.media" }],
      [{ text: "🏠 القائمة الرئيسية", callback_data: "menu" }],
    ],
  };
}

export function optionalMaintenanceMediaActions(): TelegramKeyboard {
  return { keyboard: [[{ text: "📍 تحديد موقع الزيارة", request_location: true }, { text: "⏭ تخطي الموقع" }], [{ text: "📷 صورة الفلتر" }, { text: "📄 فاتورة ورقية" }], [{ text: "⏭ تخطي المرفقات" }]], one_time_keyboard: true, resize_keyboard: true };
}

function filterActions(customerId: number): TelegramKeyboard {
  return { inline_keyboard: [[{ text: "🔧 بدء صيانة لهذا الزبون", callback_data: `maintenance.customer.${customerId}` }], [{ text: "🔎 بحث جديد", callback_data: "filter.search" }, { text: "🏠 القائمة", callback_data: "menu" }]] };
}

function maintenanceLaborCurrencyActions(): TelegramKeyboard {
  return { inline_keyboard: [[{ text: "💵 أجور بالدولار", callback_data: "maintenance.labor.currency.USD" }, { text: "🇸🇾 أجور بالليرة", callback_data: "maintenance.labor.currency.SYP" }], [{ text: "↩️ لوحة الصيانة", callback_data: "maintenance.summary" }]] };
}

function maintenanceApproveActions(): TelegramKeyboard {
  return { inline_keyboard: [[{ text: "✅ نعم، اعتمد وأنشئ الفاتورة", callback_data: "maintenance.approve.confirm" }], [{ text: "↩️ عودة للوحة الصيانة", callback_data: "maintenance.summary" }]] };
}

function maintenancePartResultsActions(results: { products: Array<{ id: number; name: string }>; units: Array<{ id: number; productName: string; serialNumber: string }> }): TelegramKeyboard {
  const rows = [
    ...results.units.map(unit => [{ text: `🔢 ${unit.productName} · ${unit.serialNumber}`, callback_data: `maintenance.part.unit.${unit.id}` }]),
    ...results.products.map(product => [{ text: `🧰 ${product.name}`, callback_data: `maintenance.part.product.${product.id}` }]),
  ];
  return { inline_keyboard: [...rows.slice(0, 10), [{ text: "↩️ لوحة الصيانة", callback_data: "maintenance.summary" }]] };
}

export function formatDashboardMessage(data: { todayMaintenance: number; upcomingVisits: number; lowStock: unknown[]; debts: { usd: string | number; syp: string | number } }) {
  return `📊 *ملخص العمل اليوم*\n\n🔧 صيانة اليوم: *${data.todayMaintenance}*\n📅 زيارات الأسبوع: *${data.upcomingVisits}*\n📦 أصناف ناقصة: *${data.lowStock.length}*\n💳 ديون قائمة: *$${data.debts.usd}* و *${data.debts.syp} ل.س*\n\nاختر الإجراء التالي من القائمة.`;
}

export function formatHelpMessage() {
  return "❔ *دليل سريع*\n\nاستخدم الأزرار للعمليات اليومية: زبون، بيع وتركيب RO، صيانة، مواعيد، مخزون وحسابات. كل مسار يشرح الخطوة التالية قبل أن يحفظ أي عملية.\n\n👤 *زبون وفلتر RO:* ابحث برقم الهاتف؛ للزبون الموجود اختر بيع/تركيب RO أو صيانة أو حفظ فقط. بيع RO ينشئ الجهاز ومراحل المتابعة، ثم يفتح مسودة بيع وتركيب للفاتورة والقطع.\n💳 *دفعة:* اختر فاتورة معتمدة ثم العملة والمبلغ؛ لا يدمج النظام الدولار والليرة.\n📅 *موعد:* اختر «موعد جديد»، ابحث بالهاتف ثم أدخل التاريخ والوقت والوصف الاختياري.\n📦 *مخزون:* راجع النواقص، أو اختر «صنف جديد» لإنشاء صنف بأسعار USD وSYP مستقلة، أو «استلام شراء» للبحث عن الصنف ثم إدخال الكمية والتكلفة.\n💸 *مصروف:* اختر العملة ثم المبلغ والفئة والوصف الاختياري؛ يسجل النظام حركة الصندوق في العملة نفسها.\n🏭 *مشروع صناعي:* اختر «مشروع صناعي»، ابحث عن الزبون ثم أضف مواصفات وعرضاً اختيارياً بالدولار والليرة.\n🔒 *إعدادات حساسة:* الربط والتصفير وإدارة المسؤولين تتطلب صلاحية وتأكيداً صريحاً؛ لا تشارك رموز التأكيد.\n\n⌨️ الأوامر المتقدمة:\n/filter رقم_الهاتف أو RO-XXXX — حالة الجهاز والمراحل\n/critical — أجهزة RO الحرجة والتي تحتاج متابعة\n/approve رمز_الصيانة — اعتماد صيانة بعد مراجعة الأجور والقطع\n/payment رمز_الفاتورة USD|SYP المبلغ — تسجيل دفعة\n/admins — قائمة الأرقام الإدارية\n/verify — الربط تلقائياً بالمعرّف المعتمد أو بجهة الاتصال الشخصية\n/reset الرمز — تأكيد التصفير فقط بعد طلب الرمز من لوحة القيادة\n/cancel — إلغاء الخطوة الحالية\n/menu — العودة للقائمة";
}

export async function telegramApi(method: string, body: Record<string, unknown>) {
  const token = BOT_TOKEN(); if (!token) throw new Error("لم يُضبط توكن تيليجرام بعد");
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json() as { ok: boolean; description?: string };
  if (!result.ok) throw new Error(result.description ?? "فشل طلب تيليجرام");
  return result;
}

async function send(chatId: string, text: string, keyboard: boolean | TelegramKeyboard = false) {
  return telegramApi("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "Markdown",
    reply_markup: keyboard === true ? undefined : keyboard || undefined,
  });
}

export async function deliverPendingOperationalAlerts() {
  if (!BOT_TOKEN()) return { sent: 0, skipped: "bot_not_configured" as const };
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const [owners, pending, notificationSetting] = await Promise.all([
    db.select({ chatId: telegramLinks.telegramChatId }).from(telegramLinks).where(and(eq(telegramLinks.linkType, "owner"), eq(telegramLinks.isActive, true))).limit(20),
    db.select().from(notifications).where(and(eq(notifications.channel, "web"), eq(notifications.status, "pending"))).limit(100),
    getSetting("business.notifications"),
  ]);
  const configured = notificationSetting?.value && typeof notificationSetting.value === "object" ? notificationSetting.value as { recipientChatIds?: unknown } : {};
  const recipientChatIds = Array.isArray(configured.recipientChatIds) ? configured.recipientChatIds.filter((chatId): chatId is string => typeof chatId === "string" && /^-?\d{5,32}$/.test(chatId)) : [];
  const recipients = recipientChatIds.length ? owners.filter(owner => recipientChatIds.includes(owner.chatId)) : owners;
  if (!recipients.length || !pending.length) return { sent: 0 };
  let sent = 0;
  for (const notification of pending) {
    try {
      const title = notification.eventType === "ro.health" ? "💧 تنبيه صحة RO" : notification.eventType === "appointment.reminder" ? "📅 تذكير موعد" : notification.eventType === "inventory.low_stock" ? "📦 تنبيه مخزون" : notification.eventType === "sync.failed" ? "🔄 فشل مزامنة" : notification.eventType === "backup.failed" ? "🗄️ فشل نسخة احتياطية" : "🔔 تنبيه تشغيلي";
      await Promise.all(recipients.map(owner => telegramApi("sendMessage", { chat_id: owner.chatId, text: `${title}\n\n${notification.body}\n\nاستخدم /menu للوصول إلى إجراءات البوت.`, reply_markup: MENU })));
      await db.update(notifications).set({ channel: "telegram", status: "sent", sentAt: new Date(), attempts: notification.attempts + 1, lastError: null }).where(eq(notifications.id, notification.id));
      sent += 1;
    } catch (error) {
      await db.update(notifications).set({ status: "failed", attempts: notification.attempts + 1, lastError: error instanceof Error ? error.message.slice(0, 1000) : "telegram_delivery_failed" }).where(eq(notifications.id, notification.id));
    }
  }
  return { sent };
}
async function answerCallback(id: string) { return telegramApi("answerCallbackQuery", { callback_query_id: id }); }

async function downloadTelegramFile(fileId: string, mimeType: string) {
  const token = BOT_TOKEN(); if (!token) throw new Error("لم يُضبط توكن تيليجرام بعد");
  const lookup = await telegramApi("getFile", { file_id: fileId }) as { result?: { file_path?: string } };
  const filePath = lookup.result?.file_path; if (!filePath) throw new Error("لم يرسل تيليجرام مسار الملف");
  const response = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`); if (!response.ok) throw new Error("تعذر تنزيل ملف تيليجرام");
  const buffer = Buffer.from(await response.arrayBuffer()); if (!buffer.length || buffer.length > TELEGRAM_FILE_LIMIT) throw new Error("حجم ملف تيليجرام يجب ألا يتجاوز 5 ميغابايت");
  return `data:${mimeType};base64,${buffer.toString("base64")}`;
}

async function closeMaintenanceMediaStep(chatId: string, maintenanceExternalId: string, intro: string) {
  await setConversation(chatId, "maintenance.panel", { maintenanceExternalId });
  await send(chatId, "⌨️ تم إغلاق لوحة الموقع والمرفقات لهذه الخطوة.", REMOVE_REPLY_KEYBOARD);
  await sendMaintenancePanel(chatId, maintenanceExternalId, intro);
}

export async function sendInvoiceMaintenanceEvidence(chatId: string, maintenanceJobId: number | null) {
  if (!maintenanceJobId) return;
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const job = (await db.select({ id: maintenanceJobs.id, displayNumber: maintenanceJobs.displayNumber, locationId: maintenanceJobs.locationId }).from(maintenanceJobs).where(eq(maintenanceJobs.id, maintenanceJobId)).limit(1))[0];
  if (!job) return;
  const [location, attachments] = await Promise.all([
    job.locationId ? db.select({ latitude: customerLocations.latitude, longitude: customerLocations.longitude, addressDescription: customerLocations.addressDescription, label: customerLocations.label }).from(customerLocations).where(eq(customerLocations.id, job.locationId)).limit(1).then(rows => rows[0]) : Promise.resolve(undefined),
    db.select({ originalName: files.originalName, mimeType: files.mimeType, storageKey: files.storageKey }).from(files).where(eq(files.maintenanceJobId, job.id)).orderBy(desc(files.createdAt)).limit(10),
  ]);
  await send(chatId, `📎 *مرفقات ${job.displayNumber ?? "الصيانة"}*\nالموقع والملفات التالية مرتبطة مباشرة بهذه الفاتورة عبر مسودة الصيانة المعتمدة.`, false);
  if (location?.latitude !== null && location?.longitude !== null && location?.latitude !== undefined && location?.longitude !== undefined) {
    const latitude = Number(location.latitude); const longitude = Number(location.longitude);
    if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
      await telegramApi("sendLocation", { chat_id: chatId, latitude, longitude });
      const mapsUrl = `https://maps.google.com/?q=${latitude},${longitude}`;
      await send(chatId, `📍 *موقع الزيارة*${location.label ? ` — ${location.label}` : ""}${location.addressDescription ? `\n${location.addressDescription}` : ""}\n${mapsUrl}`, false);
    }
  }
  if (!attachments.length) { await send(chatId, "📎 لا توجد صور أو ملفات PDF محفوظة لهذه الصيانة.", false); return; }
  for (const attachment of attachments) {
    const url = await storageGetSignedUrl(attachment.storageKey);
    const caption = attachment.mimeType.startsWith("image/") ? `📷 صورة فلتر: ${attachment.originalName}` : `📄 فاتورة ورقية: ${attachment.originalName}`;
    try {
      await telegramApi(attachment.mimeType.startsWith("image/") ? "sendPhoto" : "sendDocument", attachment.mimeType.startsWith("image/") ? { chat_id: chatId, photo: url, caption } : { chat_id: chatId, document: url, caption });
    } catch {
      await send(chatId, `${caption}\nرابط خاص موقّت: ${url}`, false);
    }
  }
}

async function handleTelegramMedia(chatId: string, actorUserId: number, message: NonNullable<TelegramUpdate["message"]>) {
  const { current, maintenanceExternalId } = await maintenanceContext(chatId);
  const attachment = classifyTelegramMaintenanceAttachment(message);
  const expected = current.state;
  if (!expected.startsWith("maintenance.media.")) {
    await send(chatId, "⚠️ لا توجد خطوة مرفق مفتوحة الآن. افتح «الموقع والمرفقات» من لوحة الصيانة قبل الإرسال.", maintenanceActions());
    return;
  }
  if (attachment === "location" && message.location) {
    if (expected !== "maintenance.media.choose" && expected !== "maintenance.media.location") { await setConversation(chatId, "maintenance.media.choose", { maintenanceExternalId }); await send(chatId, "⚠️ عدت إلى اختيار المرفق. اختر الموقع أو الصورة أو PDF من اللوحة.", optionalMaintenanceMediaActions()); return; }
    await saveTelegramMaintenanceLocation({ maintenanceExternalId, latitude: message.location.latitude, longitude: message.location.longitude, actorUserId });
    await closeMaintenanceMediaStep(chatId, maintenanceExternalId, "📍 تم حفظ موقع الزيارة المنزلية وربطه بمسودة الصيانة.");
    return;
  }
  const photo = message.photo?.at(-1); const document = message.document;
  if (attachment === "none") return;
  if (attachment === "unsupported") { await setConversation(chatId, "maintenance.media.choose", { maintenanceExternalId }); await send(chatId, "⚠️ أرسل صورة أو مستند PDF فقط؛ حد الملف 5 ميغابايت.", optionalMaintenanceMediaActions()); return; }
  const fileId = photo?.file_id ?? document?.file_id; if (!fileId) return;
  if (photo && expected !== "maintenance.media.photo") { await setConversation(chatId, "maintenance.media.choose", { maintenanceExternalId }); await send(chatId, "⚠️ اختر «صورة الفلتر» أولاً من لوحة المرفقات.", optionalMaintenanceMediaActions()); return; }
  if (document && expected !== "maintenance.media.pdf") { await setConversation(chatId, "maintenance.media.choose", { maintenanceExternalId }); await send(chatId, "⚠️ اختر «فاتورة ورقية» أولاً من لوحة المرفقات.", optionalMaintenanceMediaActions()); return; }
  const declaredSize = photo?.file_size ?? document?.file_size ?? 0; if (declaredSize > TELEGRAM_FILE_LIMIT) { await setConversation(chatId, "maintenance.media.choose", { maintenanceExternalId }); await send(chatId, "⚠️ حجم الملف يتجاوز 5 ميغابايت، لم يُحفظ شيء. اختر المرفق من جديد.", optionalMaintenanceMediaActions()); return; }
  const mimeType = photo ? "image/jpeg" : "application/pdf"; const originalName = photo ? `telegram-photo-${Date.now()}.jpg` : (document?.file_name?.slice(0, 120) || `telegram-document-${Date.now()}.pdf`);
  const base64 = await downloadTelegramFile(fileId, mimeType);
  await uploadBusinessFile({ entityType: "maintenance", entityExternalId: maintenanceExternalId, originalName, mimeType, base64, actorUserId });
  await closeMaintenanceMediaStep(chatId, maintenanceExternalId, photo ? "📷 تم حفظ الصورة الخاصة وربطها بمسودة الصيانة." : "📄 تم حفظ مستند PDF وربطه بمسودة الصيانة.");
}
async function requestAdminContact(chatId: string) { return telegramApi("sendMessage", { chat_id: chatId, text: "🔐 *ربط مسؤول*\n\nاضغط «ربط كمسؤول» وشارك جهة اتصالك الشخصية فقط. لا تكتب الرقم في المحادثة؛ سيطابقه النظام مع الأرقام المعتمدة.", parse_mode: "Markdown", reply_markup: ADMIN_CONTACT_REQUEST }); }

async function approvedAdminPhones() {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const setting = (await db.select().from(appSettings).where(eq(appSettings.key, ADMIN_PHONE_KEY)).limit(1))[0];
  const value = Array.isArray(setting?.value) ? setting.value : [];
  return value.filter((phone): phone is string => typeof phone === "string").map(normalizePhone);
}

async function approvedAdminTelegramIds() {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const setting = (await db.select().from(appSettings).where(eq(appSettings.key, ADMIN_ID_KEY)).limit(1))[0];
  const value = Array.isArray(setting?.value) ? setting.value : [];
  return value.filter((id): id is string => typeof id === "string" && /^\d{5,32}$/.test(id));
}

async function updateApprovedAdminPhones(phones: string[], actorUserId: number) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const value = Array.from(new Set(phones.map(normalizePhone).filter(Boolean))).slice(0, 10);
  if (!value.length) throw new Error("يجب إبقاء رقم إداري واحد على الأقل");
  await db.insert(appSettings).values({ key: ADMIN_PHONE_KEY, value, description: "أرقام جهات الاتصال المخولة لإدارة بوت تيليجرام", updatedByUserId: actorUserId }).onDuplicateKeyUpdate({ set: { value, updatedByUserId: actorUserId } });
  await db.insert(auditLogs).values({ actorUserId, action: "telegram.admin_phones.update", entityType: "setting", entityExternalId: ADMIN_PHONE_KEY, afterData: { count: value.length } });
  return value;
}

async function isTelegramOwner(chatId: string) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  return Boolean((await db.select({ id: telegramLinks.id }).from(telegramLinks).where(and(eq(telegramLinks.telegramChatId, chatId), eq(telegramLinks.linkType, "owner"), eq(telegramLinks.isActive, true))).limit(1))[0]);
}

export function isApprovedPersonalAdminContact(telegramUserId: string, contact: { phone_number: string; user_id?: number | string } | undefined, approvedPhones: string[]) {
  return Boolean(contact?.phone_number && String(contact.user_id ?? "") === telegramUserId && approvedPhones.map(normalizePhone).includes(normalizePhone(contact.phone_number)));
}

export function isApprovedTelegramAdminId(telegramUserId: string, approvedIds: string[]) {
  return approvedIds.includes(telegramUserId);
}

export function canManageTelegramAdmins(isOwner: boolean) {
  return isOwner;
}

async function pairAdminContact(chatId: string, telegramUserId: string, contact?: { phone_number: string; user_id?: number | string }) {
  const phones = await approvedAdminPhones(); if (!isApprovedPersonalAdminContact(telegramUserId, contact, phones)) return false;
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const owner = (await db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1))[0];
  if (!owner) throw new Error("لا يوجد حساب مالك في النظام");
  await db.insert(telegramLinks).values({ telegramUserId, telegramChatId: chatId, userId: owner.id, linkType: "owner", isActive: true }).onDuplicateKeyUpdate({ set: { telegramChatId: chatId, userId: owner.id, isActive: true } });
  await db.insert(auditLogs).values({ actorUserId: owner.id, action: "telegram.owner_contact_link", entityType: "telegram_link", entityExternalId: telegramUserId, afterData: { chatId } });
  return true;
}

async function pairAdminTelegramId(chatId: string, telegramUserId: string) {
  if (!isApprovedTelegramAdminId(telegramUserId, await approvedAdminTelegramIds())) return false;
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const owner = (await db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1))[0];
  if (!owner) throw new Error("لا يوجد حساب مالك في النظام");
  await db.insert(telegramLinks).values({ telegramUserId, telegramChatId: chatId, userId: owner.id, linkType: "owner", isActive: true }).onDuplicateKeyUpdate({ set: { telegramChatId: chatId, userId: owner.id, isActive: true } });
  await db.insert(auditLogs).values({ actorUserId: owner.id, action: "telegram.owner_id_link", entityType: "telegram_link", entityExternalId: telegramUserId, afterData: { chatId } });
  return true;
}

export async function requestBusinessReset(actorUserId: number) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const owners = await db.select({ chatId: telegramLinks.telegramChatId }).from(telegramLinks).where(and(eq(telegramLinks.linkType, "owner"), eq(telegramLinks.isActive, true)));
  if (!owners.length) throw new Error("لا يوجد مسؤول تيليجرام مربوط لإرسال رمز التأكيد");
  const code = String(randomInt(100000, 999999));
  const value = { codeHash: createHash("sha256").update(code).digest("hex"), expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(), actorUserId };
  await db.insert(appSettings).values({ key: RESET_REQUEST_KEY, value, description: "طلب تصفير بيانات الأعمال بانتظار تأكيد تيليجرام", updatedByUserId: actorUserId }).onDuplicateKeyUpdate({ set: { value, updatedByUserId: actorUserId } });
  await Promise.all(owners.map(owner => send(owner.chatId, `⚠️ *تأكيد تصفير بيانات الأعمال*\n\nسيُحذف الزبائن والصيانات والفواتير والمخزون والمشاريع والبيانات التجريبية، بينما تبقى حسابات المسؤولين والإعدادات وسجل التدقيق.\n\nللتأكيد خلال 10 دقائق أرسل:\n/reset ${code}\n\nلا تشارك هذا الرمز.`, BACK_TO_MENU)));
  await writeAudit({ actorUserId, action: "business.reset.requested", entityType: "business", afterData: { recipients: owners.length, expiresAt: value.expiresAt } });
  return { sentTo: owners.length, expiresAt: value.expiresAt };
}

async function confirmBusinessReset(chatId: string, actorUserId: number, code: string) {
  if (!await isTelegramOwner(chatId)) throw new Error("فقط المسؤول المربوط يستطيع تأكيد التصفير");
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const setting = (await db.select().from(appSettings).where(eq(appSettings.key, RESET_REQUEST_KEY)).limit(1))[0];
  const value = (setting?.value ?? {}) as { codeHash?: string; expiresAt?: string };
  const valid = Boolean(value.codeHash && value.expiresAt && new Date(value.expiresAt).getTime() > Date.now() && value.codeHash === createHash("sha256").update(code).digest("hex"));
  if (!valid) return false;
  await resetBusinessData(actorUserId);
  await db.update(appSettings).set({ value: { confirmedAt: new Date().toISOString(), confirmedByUserId: actorUserId }, updatedByUserId: actorUserId }).where(eq(appSettings.key, RESET_REQUEST_KEY));
  return true;
}

async function conversation(chatId: string): Promise<Conversation> {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const found = (await db.select().from(telegramConversations).where(eq(telegramConversations.telegramChatId, chatId)).limit(1))[0];
  return { state: found?.state ?? "idle", context: found?.context ?? {} };
}
async function setConversation(chatId: string, state: string, context: Record<string, unknown> = {}) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  await db.insert(telegramConversations).values({ telegramChatId: chatId, state, context }).onDuplicateKeyUpdate({ set: { state, context } });
}
async function linkedUser(chatId: string) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  return (await db.select({ id: users.id, name: users.name }).from(telegramLinks).innerJoin(users, eq(telegramLinks.userId, users.id)).where(and(eq(telegramLinks.telegramChatId, chatId), eq(telegramLinks.isActive, true))).limit(1))[0];
}
async function pair(chatId: string, telegramUserId: string, code: string) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const setting = (await db.select().from(appSettings).where(eq(appSettings.key, "business.telegram")).limit(1))[0];
  const value = (setting?.value ?? {}) as { pairingCodeHash?: string; pairingExpiresAt?: string; pairingUserId?: number };
  const valid = value.pairingCodeHash === createHash("sha256").update(code).digest("hex") && value.pairingExpiresAt && new Date(value.pairingExpiresAt).getTime() > Date.now() && value.pairingUserId;
  if (!valid) return false;
  await db.insert(telegramLinks).values({ telegramUserId, telegramChatId: chatId, userId: value.pairingUserId, linkType: "owner" }).onDuplicateKeyUpdate({ set: { userId: value.pairingUserId, telegramChatId: chatId, isActive: true } });
  await db.update(appSettings).set({ value: { ...value, pairingCodeHash: undefined, pairingExpiresAt: undefined, pairingUserId: undefined } }).where(eq(appSettings.key, "business.telegram"));
  return true;
}

export async function createTelegramPairing(userId: number) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const code = String(randomInt(100000, 999999)); const value = { pairingCodeHash: createHash("sha256").update(code).digest("hex"), pairingExpiresAt: new Date(Date.now() + 10 * 60_000).toISOString(), pairingUserId: userId };
  await db.insert(appSettings).values({ key: "business.telegram", value, updatedByUserId: userId }).onDuplicateKeyUpdate({ set: { value, updatedByUserId: userId } });
  return { code, expiresAt: value.pairingExpiresAt };
}

async function maintenanceContext(chatId: string) {
  const current = await conversation(chatId);
  const maintenanceExternalId = String(current.context.maintenanceExternalId ?? "");
  if (!maintenanceExternalId) throw new Error("لا توجد مسودة صيانة مفتوحة. ابدأ صيانة جديدة أولاً.");
  return { current, maintenanceExternalId };
}

async function maintenanceSummary(maintenanceExternalId: string) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const job = (await db.select().from(maintenanceJobs).where(eq(maintenanceJobs.externalId, maintenanceExternalId)).limit(1))[0];
  if (!job) throw new Error("مسودة الصيانة غير موجودة");
  const items = await db.select().from(maintenanceItems).where(eq(maintenanceItems.maintenanceJobId, job.id));
  const partsUsd = items.reduce((sum, item) => sum + Number(item.quantity) * Number(item.unitPriceUsd), 0);
  const partsSyp = items.reduce((sum, item) => sum + Number(item.quantity) * Number(item.unitPriceSyp), 0);
  const totalUsd = partsUsd + Number(job.laborUsd); const totalSyp = partsSyp + Number(job.laborSyp);
  return { job, items, partsUsd, partsSyp, totalUsd, totalSyp };
}

async function sendMaintenancePanel(chatId: string, maintenanceExternalId: string, intro?: string) {
  const summary = await maintenanceSummary(maintenanceExternalId);
  const itemsText = summary.items.length ? summary.items.map(item => `• ${item.description} × ${item.quantity}`).join("\n") : "لا توجد قطع مضافة";
  await send(chatId, `${intro ? `${intro}\n\n` : ""}🔧 *لوحة ${summary.job.displayNumber ?? "مسودة الصيانة"}*\n\n💵 الأجور: *$${summary.job.laborUsd}* · *${summary.job.laborSyp} ل.س*\n🧰 القطع: *${summary.items.length}*\n${itemsText}\n\n🧾 الإجمالي المتوقع: *$${summary.totalUsd}* · *${summary.totalSyp} ل.س*\n\nلن يُخصم المخزون ولن تصدر فاتورة قبل الاعتماد النهائي.`, maintenanceActions());
}

async function sendRoFilterStatus(chatId: string, reference: string) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const ref = reference.trim(); const isQr = /^RO-[A-Z0-9-]+$/i.test(ref);
  const rows = isQr
    ? await db.select({ deviceId: devices.id, displayName: devices.displayName, qrCode: devices.qrCode, tdsBefore: devices.tdsBefore, tdsAfter: devices.tdsAfter, customerId: customers.id, customerName: customers.name }).from(devices).innerJoin(customers, eq(devices.customerId, customers.id)).where(eq(devices.qrCode, ref.toUpperCase())).limit(5)
    : await db.select({ deviceId: devices.id, displayName: devices.displayName, qrCode: devices.qrCode, tdsBefore: devices.tdsBefore, tdsAfter: devices.tdsAfter, customerId: customers.id, customerName: customers.name }).from(devices).innerJoin(customers, eq(devices.customerId, customers.id)).where(and(eq(customers.phoneNormalized, normalizePhone(ref)), eq(customers.status, "active"))).limit(5);
  if (!rows.length) { await send(chatId, "⚠️ لم أعثر على جهاز بهذا الرمز أو زبون بهذا الهاتف. أرسل رقم الهاتف كاملاً أو رمز QR يبدأ بـ RO-.", BACK_TO_MENU); return; }
  const components = await db.select().from(deviceComponents).where(and(inArray(deviceComponents.deviceId, rows.map(row => row.deviceId)), eq(deviceComponents.status, "active")));
  for (const device of rows) {
    const stages = components.filter(stage => stage.deviceId === device.deviceId).sort((a, b) => (a.stageNumber ?? 999) - (b.stageNumber ?? 999));
    const dueDays = stages.map(stage => daysUntilReplacement(stage.nextReplacementAt));
    const roHealthThresholds = await getRoHealthThresholds(); const rejectionRate = membraneRejectionRate(device.tdsBefore, device.tdsAfter); const diagnosis = tdsPerformanceDiagnosis(device.tdsBefore, device.tdsAfter, roHealthThresholds); const status = roHealthStatus(rejectionRate, dueDays, roHealthThresholds);
    const statusText = status === "OPTIMAL" ? "✅ بحالة جيدة" : status === "ATTENTION_NEEDED" ? "⏳ تحتاج متابعة" : "⚠️ تحتاج صيانة عاجلة";
    const stageText = stages.length ? stages.map(stage => { const days = daysUntilReplacement(stage.nextReplacementAt); return `• ${stage.stageNumber ?? "–"}. ${stage.displayName}: ${days === null ? "تاريخ غير محدد" : days <= 0 ? `منتهية منذ ${Math.abs(days)} يوم` : `متبقي ${days} يوم`}`; }).join("\n") : "لا توجد مراحل مسجلة للجهاز.";
    await send(chatId, `💧 *حالة جهاز RO*\n\n👤 الزبون: *${device.customerName}*\n🔖 الجهاز: *${device.displayName}*\n🔢 الرمز: ${device.qrCode}\n📊 TDS الداخل / الخارج: *${device.tdsBefore ?? "–"} / ${device.tdsAfter ?? "–"}*\n🧪 كفاءة الممبرين: *${rejectionRate === null ? "تحتاج قراءات" : `${rejectionRate}%`}*\n💡 *${diagnosis.title}:* ${diagnosis.detail}\n🚦 الحالة: *${statusText}*\n\n*المراحل:*\n${stageText}\n\n_هذا تقييم لأداء الممبرين من قراءات TDS، وليس حكماً على صلاحية المياه للشرب._`, filterActions(device.customerId));
  }
}

async function sendRoFollowUpDevices(chatId: string) {
  const [critical, attention] = await Promise.all([listRoHealthDevices("CRITICAL"), listRoHealthDevices("ATTENTION_NEEDED")]);
  const devicesToFollow = [...critical, ...attention].slice(0, 10);
  if (!devicesToFollow.length) { await send(chatId, "✅ جميع أجهزة RO المسجلة بحالة جيدة حالياً، أو لا توجد قراءات كافية للتقييم.", true); return; }
  const rows = devicesToFollow.map(device => [{ text: `🔧 ${device.status === "CRITICAL" ? "عاجل" : "متابعة"}: ${device.displayName} · ${device.customerName}`, callback_data: `maintenance.customer.${device.customerId}` }]);
  const text = devicesToFollow.map(device => `• ${device.status === "CRITICAL" ? "⚠️" : "⏳"} ${device.qrCode} — ${device.customerName} — كفاءة ${device.rejectionRate === null ? "غير مسجلة" : `${device.rejectionRate}%`}`).join("\n");
  await send(chatId, `⚠️ *أجهزة RO تحتاج متابعة*\n\n${text}\n\nاختر جهازاً لبدء صيانة للزبون.`, { inline_keyboard: [...rows, [{ text: "🏠 القائمة", callback_data: "menu" }]] });
}

async function menuAction(chatId: string, userId: number, action: string) {
  if (action === "menu") { await setConversation(chatId, "idle"); await send(chatId, "⌨️ تم إغلاق لوحة الخطوة السابقة.", REMOVE_REPLY_KEYBOARD); await send(chatId, "🏠 *القائمة الرئيسية*\nاختر الإجراء اليومي الذي تريد تنفيذه.", MENU); return; }
  if (action === "help") { await send(chatId, formatHelpMessage(), true); return; }
  if (action === "dashboard") { const data = await getDashboardSummary(); await send(chatId, formatDashboardMessage(data), true); return; }
  if (action === "inventory") { const items = await listInventoryProducts(); const low = items.filter(item => Number(item.quantity) <= Number(item.product.reorderLevel)).slice(0, 10); await send(chatId, low.length ? `📦 *الأصناف الناقصة*\n\n${low.map(item => `• ${item.product.name}: *${item.quantity}*`).join("\n")}` : "✅ لا توجد أصناف منخفضة حالياً.", true); return; }
  if (action === "inventory.purchase") { await setConversation(chatId, "purchase.search"); await send(chatId, "📥 *استلام شراء — 1 من 2*\n\nأرسل اسم الصنف أو الباركود. سأعرض الأصناف النشطة لتختار منها قبل تسجيل الكمية والتكلفة.", BACK_TO_MENU); return; }
  if (action === "inventory.product.create") { await setConversation(chatId, "product.name"); await send(chatId, "📦 *صنف مخزون جديد — 1 من 2*\n\nأرسل اسم الصنف، أو اختر تخطي لإنشاء صنف مؤقت يحتاج مراجعة قبل استخدامه.", productNameSkipActions()); return; }
  if (action === "appointments") { const appointments = await listAppointments(); const upcoming = appointments.filter(item => ["new", "pending_confirmation", "confirmed", "on_the_way", "in_progress"].includes(item.status)).slice(0, 10); await send(chatId, upcoming.length ? `📅 *المواعيد المفتوحة*\n\n${upcoming.map(item => `• زبون #${item.customerId} — ${item.scheduledAt ? new Date(item.scheduledAt).toLocaleString("ar-SY") : "غير محدد"}`).join("\n")}` : "✅ لا توجد مواعيد مفتوحة.", true); return; }
  if (action === "appointment.create") { await setConversation(chatId, "appointment.phone"); await send(chatId, "📅 *موعد متابعة جديد — 1 من 3*\n\nأرسل رقم هاتف الزبون. لن ننشئ موعداً قبل العثور على الزبون.", BACK_TO_MENU); return; }
  if (action === "finance") { const data = await financeOverview(); await send(chatId, `💰 *الحسابات اليوم*\n\n📈 مبيعات: *$${data.sales.usd}* · *${data.sales.syp} ل.س*\n💳 ديون: *$${data.debt.usd}* · *${data.debt.syp} ل.س*\n💵 الصندوق: *$${data.cash.usd}* · *${data.cash.syp} ل.س*`, true); return; }
  if (action === "expense.create") { await setConversation(chatId, "expense.currency"); await send(chatId, "💸 *تسجيل مصروف — 1 من 4*\n\nاختر عملة المصروف. لا يجمع النظام الدولار والليرة في سجل واحد.", expenseCurrencyActions()); return; }
  if (action === "projects") { const projects = await listIndustrialProjects(); await send(chatId, projects.length ? `🏭 *المشاريع الصناعية*\n\n${projects.slice(0, 10).map(item => `• ${item.displayNumber}: ${item.status}`).join("\n")}` : "✅ لا توجد مشاريع صناعية حالياً.", true); return; }
  if (action === "reports.summary") { const report = await reportsOverview(); const activeProjects = report.projects.filter(project => project.status !== "delivered" && project.status !== "cancelled").length; await send(chatId, `📊 *التقرير التشغيلي المختصر*\n\n🧾 الفواتير المعتمدة: ${report.invoices.length}\n💰 إجمالي الفواتير: *$${report.financial.usd}* · *${report.financial.syp} ل.س*\n💳 المدفوع: *$${report.financial.paidUsd}* · *${report.financial.paidSyp} ل.س*\n📌 الديون: *$${report.financial.debtUsd}* · *${report.financial.debtSyp} ل.س*\n💸 المصروفات: *$${report.financial.expensesUsd}* · *${report.financial.expensesSyp} ل.س*\n📦 أصناف عند الحد أو أقل: ${report.lowStock.length}\n🔧 مسودات صيانة: ${report.maintenanceByStatus.draft ?? 0}\n🏭 مشاريع غير مكتملة: ${activeProjects}\n⚙️ أوامر تصنيع: ${report.manufacturingOrders.length}\n\nللتصدير التفصيلي Excel أو PDF، افتح التقارير من لوحة الويب.`, true); return; }
  if (action === "project.create") { await setConversation(chatId, "project.phone"); await send(chatId, "🏭 *مشروع محطة صناعية — 1 من 2*\n\nأرسل رقم هاتف الزبون. سيُربط المشروع بزبون موجود فقط للحفاظ على ملف موحد وفواتير دقيقة.", BACK_TO_MENU); return; }
  if (action === "filter.search") { await setConversation(chatId, "filter.search"); await send(chatId, "💧 *حالة فلتر RO*\n\nأرسل رقم هاتف الزبون أو رمز الجهاز الذي يبدأ بـ RO-. سأعرض قراءات TDS وكفاءة الممبرين والمراحل المتبقية.", BACK_TO_MENU); return; }
  if (action === "filter.alerts") { await sendRoFollowUpDevices(chatId); return; }
  if (action === "notifications") { const result = await scanOperationalNotifications(userId); const delivery = await deliverPendingOperationalAlerts(); await send(chatId, `🔔 *اكتمل فحص التنبيهات*\n\n✨ تنبيهات جديدة: ${result.created}\n📅 مواعيد قريبة: ${result.upcomingVisits}\n📦 أصناف منخفضة: ${result.lowStock}\n💧 أجهزة RO تحتاج متابعة: ${result.roAlerts}\n🔄 فشل مزامنة: ${result.syncFailures}\n🗄️ فشل نسخ: ${result.backupFailures}\n📨 تنبيهات أُرسلت للمسؤولين: ${delivery.sent}`, true); return; }
  if (action === "customer.create") { await setConversation(chatId, "customer.name"); await send(chatId, "👤 *زبون جديد — 1 من 2*\n\nأرسل اسم الزبون. بعده سنطلب رقم الهاتف فقط.", BACK_TO_MENU); return; }
  if (action === "customer.search") { await setConversation(chatId, "customer.search"); await send(chatId, "🔎 *بحث عن زبون*\n\nأرسل رقم الهاتف أو الاسم أو جزءاً من الاسم. عند تعدد النتائج سأعرض قائمة آمنة للاختيار.", BACK_TO_MENU); return; }
  if (action === "maintenance.create") { await setConversation(chatId, "maintenance.phone"); await send(chatId, "🔧 *صيانة سريعة*\n\nأرسل رقم الهاتف أو الاسم أو جزءاً من الاسم. إن كان الرقم جديداً سأطلب الاسم فقط ثم أعرض لك إجراءات الزبون الذكية.", BACK_TO_MENU); return; }
  if (action === "payment.start") { await setConversation(chatId, "payment.invoice"); await send(chatId, "💳 *تسجيل دفعة — 1 من 3*\n\nأرسل رقم الفاتورة الظاهر، أو رمزها الداخلي. لن تُسجل أية حركة قبل اختيار العملة والمبلغ.", BACK_TO_MENU); return; }
  if (action === "invoices.search") { await setConversation(chatId, "invoices.phone"); await send(chatId, "📜 *فواتير زبون*\n\nأرسل رقم هاتف الزبون لعرض الفواتير السابقة مرتبة بالتاريخ.", BACK_TO_MENU); return; }
  const selectedInvoiceCustomer = /^invoices\.customer\.(\d+)$/.exec(action);
  if (selectedInvoiceCustomer) {
    const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
    const customerId = Number(selectedInvoiceCustomer[1]);
    const customer = (await db.select({ id: customers.id, name: customers.name }).from(customers).where(and(eq(customers.id, customerId), eq(customers.status, "active"))).limit(1))[0];
    if (!customer) { await send(chatId, "⚠️ لم يعد ملف الزبون متاحاً. ابحث من جديد.", BACK_TO_MENU); return; }
    const rows = await db.select({ externalId: invoices.externalId, displayNumber: invoices.displayNumber, totalUsd: invoices.totalUsd, totalSyp: invoices.totalSyp, createdAt: invoices.createdAt }).from(invoices).where(eq(invoices.customerId, customer.id)).orderBy(desc(invoices.createdAt)).limit(20);
    if (!rows.length) { await send(chatId, `📜 لا توجد فواتير مسجلة للزبون *${customer.name}* حتى الآن.`, BACK_TO_MENU); return; }
    await send(chatId, `📜 *فواتير ${customer.name}*\n\nاختر فاتورة لعرض تفاصيلها.`, { inline_keyboard: rows.map(row => [{ text: `${row.displayNumber} · ${new Date(row.createdAt).toLocaleDateString("ar-SY")} · $${row.totalUsd} / ${row.totalSyp} ل.س`, callback_data: `invoice.view.${row.externalId}` }]).concat([[{ text: "🏠 القائمة", callback_data: "menu" }]]) });
    return;
  }
  if (action === "customer.only") { await setConversation(chatId, "idle"); await send(chatId, "✅ تم الاحتفاظ ببيانات الزبون فقط. تستطيع لاحقاً بيع فلتر RO أو بدء صيانة من بحث الزبون.", true); return; }
  const selectedSaleCustomer = /^customer\.sell\.(\d+)$/.exec(action);
  if (selectedSaleCustomer) {
    const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
    const customer = (await db.select({ id: customers.id, name: customers.name }).from(customers).where(and(eq(customers.id, Number(selectedSaleCustomer[1])), eq(customers.status, "active"))).limit(1))[0];
    if (!customer) { await send(chatId, "⚠️ هذا الزبون لم يعد نشطاً. ابحث برقم الهاتف مرة أخرى.", true); return; }
    await setConversation(chatId, "sale.ro.specs", { customerId: customer.id, customerName: customer.name });
    await send(chatId, `🆕 *بيع / تركيب فلتر RO للزبون ${customer.name}*\n\nأرسل المواصفات المختصرة بهذا الترتيب، وافصلها بعلامة | :\n*اسم الجهاز | الماركة | الموديل | السعة GPD | الرقم التسلسلي*\n\nمثال: فلتر مطبخ | Aqua | 6 مراحل | 75 | RO-2026-01\n\nكلها اختيارية؛ استخدم زر التخطي للاكتفاء بجهاز RO افتراضي مع مراحل المتابعة.`, roSaleSpecsActions());
    return;
  }
  const selectedPurchaseProduct = /^purchase\.product\.(\d+)$/.exec(action);
  if (selectedPurchaseProduct) {
    const current = await conversation(chatId);
    if (current.state !== "purchase.search.results") { await send(chatId, "⚠️ انتهت خطوة اختيار الصنف. ابدأ استلام شراء من جديد.", true); return; }
    const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
    const product = (await db.select({ id: products.id, name: products.name }).from(products).where(and(eq(products.id, Number(selectedPurchaseProduct[1])), eq(products.status, "active"))).limit(1))[0];
    if (!product) { await send(chatId, "⚠️ هذا الصنف لم يعد نشطاً. ابحث عنه من جديد.", true); return; }
    await setConversation(chatId, "purchase.details", { productId: product.id, productName: product.name });
    await send(chatId, `📦 الصنف: *${product.name}*\n\n📥 *استلام شراء — 2 من 2*\nأرسل: *الكمية | تكلفة القطعة USD | تكلفة القطعة SYP*\n\nمثال: 5 | 18.5 | 250000\nاكتب 0 عند عدم وجود تكلفة بإحدى العملتين.`, BACK_TO_MENU);
    return;
  }
  if (action === "sale.ro.specs.skip") {
    const current = await conversation(chatId);
    if (current.state !== "sale.ro.specs" || !Number(current.context.customerId)) { await send(chatId, "⚠️ انتهت خطوة مواصفات الجهاز. ابدأ بيع RO من بطاقة الزبون مجدداً.", true); return; }
    await setConversation(chatId, "sale.ro.notes", current.context);
    await send(chatId, "📝 أرسل وصفاً فنياً اختيارياً للفلتر أو للتركيب (مثال: ضغط المضخة، نوع الخزان، ملاحظات خاصة).", roSaleNotesActions());
    return;
  }
  if (action === "sale.ro.stock.search" || action === "sale.ro.stock.manual") {
    const current = await conversation(chatId);
    if (current.state !== "sale.ro.stock.choice") { await send(chatId, "⚠️ انتهت خطوة مصدر الفلتر. ابدأ البيع من بطاقة الزبون مجدداً.", BACK_TO_MENU); return; }
    if (action === "sale.ro.stock.manual") {
      await setConversation(chatId, "sale.ro.installation", { ...current.context, saleMode: "manual" });
      await send(chatId, "🔧 *أجور التركيب — اختيارية*\n\nاختر زر العملة التي تريد إدخال أجورها، ثم اضغط «متابعة لفترة المتابعة». يمكنك إدخال الدولار والليرة بشكل مستقل أو اختيار التركيب المجاني.", roSaleInstallationCurrencyActions({ ...current.context, saleMode: "manual" }));
      return;
    }
    await setConversation(chatId, "sale.ro.stock.search", current.context);
    await send(chatId, "📦 أرسل اسم فلتر RO من المخزون أو الباركود لاختياره. سيُخصم عند اعتماد الفاتورة فقط.", BACK_TO_MENU);
    return;
  }
  const selectedSaleProduct = /^sale\.ro\.product\.(\d+)$/.exec(action);
  if (selectedSaleProduct) {
    const current = await conversation(chatId);
    if (current.state !== "sale.ro.stock.results") { await send(chatId, "⚠️ انتهت خطوة اختيار فلتر المخزون. ابحث من جديد.", BACK_TO_MENU); return; }
    const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
    const product = (await db.select({ id: products.id, name: products.name }).from(products).where(and(eq(products.id, Number(selectedSaleProduct[1])), eq(products.status, "active"))).limit(1))[0];
    if (!product) { await send(chatId, "⚠️ هذا الفلتر لم يعد متاحاً. ابحث من جديد.", BACK_TO_MENU); return; }
    await setConversation(chatId, "sale.ro.installation", { ...current.context, saleMode: "stock", productId: product.id, productName: product.name });
    await send(chatId, `📦 اخترت *${product.name}*.\n\n🔧 *أجور التركيب — اختيارية*\nاختر زر USD أو SYP لإدخال الأجور، ثم تابع إلى فترة المتابعة.`, roSaleInstallationCurrencyActions({ ...current.context, saleMode: "stock", productId: product.id, productName: product.name }));
    return;
  }
  const salePriceCurrency = /^sale\.ro\.price\.(USD|SYP)$/.exec(action);
  if (salePriceCurrency) {
    const current = await conversation(chatId);
    if (current.state !== "sale.ro.pricing") { await send(chatId, "⚠️ انتهت خطوة سعر الفلتر. ابدأ البيع من بطاقة الزبون مجدداً.", true); return; }
    const currency = salePriceCurrency[1] as "USD" | "SYP";
    await setConversation(chatId, "sale.ro.pricing.amount", { ...current.context, currency });
    await send(chatId, `💰 أرسل *سعر الفلتر ${currency === "USD" ? "بالدولار" : "بالليرة السورية"}* فقط.\n\nمثال: ${currency === "USD" ? "85" : "1250000"}`, BACK_TO_MENU);
    return;
  }
  if (action === "sale.ro.price.done") {
    const current = await conversation(chatId);
    if (current.state !== "sale.ro.pricing" || !Array.isArray(current.context.salePriceCurrencies) || !current.context.salePriceCurrencies.length) { await send(chatId, "⚠️ اختر وأدخل سعر USD أو SYP واحداً على الأقل قبل المتابعة.", roSalePricingActions(current.context)); return; }
    await setConversation(chatId, "sale.ro.stock.choice", current.context);
    await send(chatId, "📦 هل الفلتر الذي بعته موجود في المخزون؟\n\nاختياره من المخزون يضمن خصمه *عند اعتماد الفاتورة فقط*. البند اليدوي لا يخصم أي مخزون.", roSaleStockActions());
    return;
  }
  const installationCurrency = /^sale\.ro\.installation\.(USD|SYP)$/.exec(action);
  if (installationCurrency) {
    const current = await conversation(chatId);
    if (current.state !== "sale.ro.installation") { await send(chatId, "⚠️ انتهت خطوة أجور التركيب. ابدأ البيع من بطاقة الزبون مجدداً.", true); return; }
    const currency = installationCurrency[1] as "USD" | "SYP";
    await setConversation(chatId, "sale.ro.installation.amount", { ...current.context, currency });
    await send(chatId, `🔧 أرسل *أجور التركيب ${currency === "USD" ? "بالدولار" : "بالليرة السورية"}* فقط.\n\nمثال: ${currency === "USD" ? "10" : "150000"}`, BACK_TO_MENU);
    return;
  }
  if (action === "sale.ro.installation.free" || action === "sale.ro.installation.done") {
    const current = await conversation(chatId);
    if (current.state !== "sale.ro.installation") { await send(chatId, "⚠️ انتهت خطوة أجور التركيب. ابدأ البيع من بطاقة الزبون مجدداً.", true); return; }
    const nextContext = action === "sale.ro.installation.free" ? { ...current.context, installationUsd: 0, installationSyp: 0, installationCurrencies: ["USD", "SYP"] } : current.context;
    await setConversation(chatId, "sale.ro.followup", nextContext);
    await send(chatId, "🗓️ اختر وقت أول متابعة من تاريخ البيع أو التركيب. سيُنشأ موعد متابعة حقيقي مرتبط بالزبون والجهاز.", roSaleFollowUpActions());
    return;
  }
  const followUp = /^sale\.ro\.followup\.(0|1|3|6|12)$/.exec(action);
  if (followUp) {
    const current = await conversation(chatId);
    const customerId = Number(current.context.customerId);
    if (current.state !== "sale.ro.followup" || !customerId) { await send(chatId, "⚠️ انتهت خطوة بيع فلتر RO. ابحث عن الزبون وابدأها من جديد.", true); return; }
    const months = Number(followUp[1]);
    const installedAt = new Date();
    const device = await createDevice({ customerId, createdByUserId: userId, kind: "home", stagesCount: 7, installedAt, displayName: typeof current.context.displayName === "string" ? current.context.displayName : undefined, brand: typeof current.context.brand === "string" ? current.context.brand : undefined, model: typeof current.context.model === "string" ? current.context.model : undefined, capacityGpd: typeof current.context.capacityGpd === "number" ? current.context.capacityGpd : undefined, serialNumber: typeof current.context.serialNumber === "string" ? current.context.serialNumber : undefined, notesInternal: typeof current.context.technicalNotes === "string" ? current.context.technicalNotes : undefined, deviceId: `telegram:${chatId}:${Date.now()}` });
    let followUpText = "لم يُنشأ موعد متابعة بناءً على اختيارك.";
    if (months) {
      const scheduledAt = new Date(installedAt); scheduledAt.setMonth(scheduledAt.getMonth() + months);
      const appointment = await createAppointment({ customerId, deviceId: device.id, scheduledAt, serviceType: "متابعة فلتر RO بعد البيع", notesInternal: `متابعة بعد ${months} ${months === 1 ? "شهر" : "أشهر"} من تاريخ البيع/التركيب عبر تيليجرام.`, actorUserId: userId });
      followUpText = `📅 موعد المتابعة: *${scheduledAt.toLocaleDateString("ar-SY")}* (${appointment.externalId}).`;
    }
    const saleDraft = await createMaintenanceDraft({ customerId, deviceId: device.id, createdByUserId: userId, servicePlace: "home", reason: "بيع وتركيب فلتر RO", laborUsd: Number(current.context.installationUsd ?? 0), laborSyp: Number(current.context.installationSyp ?? 0) });
    await addMaintenanceItem({ maintenanceExternalId: saleDraft.externalId, productId: current.context.saleMode === "stock" ? Number(current.context.productId) : undefined, description: typeof current.context.productName === "string" ? current.context.productName : (typeof current.context.displayName === "string" ? current.context.displayName : "فلتر RO جديد"), quantity: 1, unitPriceUsd: Number(current.context.saleUsd ?? 0), unitPriceSyp: Number(current.context.saleSyp ?? 0), actorUserId: userId });
    await setConversation(chatId, "maintenance.panel", { maintenanceExternalId: saleDraft.externalId, displayNumber: saleDraft.displayNumber });
    await sendMaintenancePanel(chatId, saleDraft.externalId, `✅ تم تسجيل فلتر RO جديد للزبون *${String(current.context.customerName ?? "")}*.\n\n🔖 رمز الجهاز: *${device.qrCode}*\n🧰 أُنشئت مراحل RO الافتراضية للمتابعة من تاريخ اليوم.\n${followUpText}\n\n🧾 فُتحت *${saleDraft.displayNumber}* كمسودة بيع وتركيب منزلية. أُضيف سعر الفلتر وأجور التركيب إن وُجدت، ولن يخصم المخزون أو تصدر الفاتورة قبل الاعتماد النهائي.`);
    await setConversation(chatId, "maintenance.media.choose", { maintenanceExternalId: saleDraft.externalId });
    await send(chatId, "📍 يمكنك الآن حفظ موقع منزل الزبون وصورة الفلتر أو تخطيهما؛ ستظهر مع فاتورة البيع بعد الاعتماد.", optionalMaintenanceMediaActions());
    return;
  }
  const selectedInvoice = /^invoice\.view\.([A-Za-z0-9_-]+)$/.exec(action);
  if (selectedInvoice) {
    const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
    const invoice = (await db.select({ id: invoices.id, customerId: invoices.customerId, maintenanceJobId: invoices.maintenanceJobId, displayNumber: invoices.displayNumber, kind: invoices.kind, status: invoices.status, totalUsd: invoices.totalUsd, totalSyp: invoices.totalSyp, paidUsd: invoices.paidUsd, paidSyp: invoices.paidSyp, createdAt: invoices.createdAt, customerName: customers.name, customerPhone: customers.phoneNormalized }).from(invoices).innerJoin(customers, eq(invoices.customerId, customers.id)).where(eq(invoices.externalId, selectedInvoice[1])).limit(1))[0];
    if (!invoice) { await send(chatId, "⚠️ لم تعد هذه الفاتورة متاحة. ابحث برقم هاتف الزبون مرة أخرى.", true); return; }
    const [items, invoicePayments] = await Promise.all([
      db.select({ description: invoiceItems.description, quantity: invoiceItems.quantity, unitPriceUsd: invoiceItems.unitPriceUsd, unitPriceSyp: invoiceItems.unitPriceSyp, discountUsd: invoiceItems.discountUsd, discountSyp: invoiceItems.discountSyp }).from(invoiceItems).where(eq(invoiceItems.invoiceId, invoice.id)),
      db.select({ amount: payments.amount, currency: payments.currency, method: payments.method, status: payments.status, createdAt: payments.createdAt }).from(payments).where(eq(payments.invoiceId, invoice.id)).orderBy(desc(payments.createdAt)),
    ]);
    const statusLabel = ({ draft: "مسودة", approved: "معتمدة", cancelled: "ملغاة", credited: "مُصحّحة" } as Record<string, string>)[invoice.status] ?? invoice.status;
    const kindLabel = ({ sale: "بيع", maintenance: "صيانة", project: "مشروع", credit_note: "إشعار دائن" } as Record<string, string>)[invoice.kind] ?? invoice.kind;
    const itemsText = items.length ? items.map(item => `• ${item.description} × ${item.quantity}\n  السعر: $${item.unitPriceUsd} · ${item.unitPriceSyp} ل.س`).join("\n") : "• لا توجد بنود مسجلة";
    const paymentText = invoicePayments.length ? invoicePayments.map(payment => `• ${payment.status === "approved" ? "✅" : "↩️"} ${payment.amount} ${payment.currency} — ${payment.method === "cash" ? "نقدي" : payment.method === "transfer" ? "تحويل" : "طريقة أخرى"}`).join("\n") : "• لا توجد دفعات";
    await send(chatId, `🧾 *${invoice.displayNumber}*\n\n👤 الزبون: *${invoice.customerName}*\n📞 الهاتف: ${invoice.customerPhone}\n📅 التاريخ: ${new Date(invoice.createdAt).toLocaleString("ar-SY")}\n🏷️ النوع: ${kindLabel}\n📌 الحالة: *${statusLabel}*\n\n🧰 *البنود*\n${itemsText}\n\n💳 *الدفعات*\n${paymentText}\n\n💰 *الإجمالي*\n$${invoice.totalUsd} · ${invoice.totalSyp} ل.س\nالمدفوع: $${invoice.paidUsd} · ${invoice.paidSyp} ل.س\nالمتبقي: $${Number(invoice.totalUsd) - Number(invoice.paidUsd)} · ${Number(invoice.totalSyp) - Number(invoice.paidSyp)} ل.س`, invoiceDetailActions(invoice.customerId));
    await sendInvoiceMaintenanceEvidence(chatId, invoice.maintenanceJobId);
    return;
  }
  const selectedCustomerSearch = /^customer\.select\.(\d+)$/.exec(action);
  if (selectedCustomerSearch) {
    const current = await conversation(chatId);
    if (current.state !== "customer.search.results") { await send(chatId, "⚠️ انتهت نتيجة البحث. ابحث عن الزبون مرة أخرى.", BACK_TO_MENU); return; }
    const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
    const customer = (await db.select().from(customers).where(and(eq(customers.id, Number(selectedCustomerSearch[1])), eq(customers.status, "active"))).limit(1))[0];
    if (!customer) { await send(chatId, "⚠️ هذه النتيجة لم تعد متاحة. ابحث من جديد.", BACK_TO_MENU); return; }
    if (current.context.purpose === "maintenance") {
      await setConversation(chatId, "maintenance.place", { customerId: customer.id, customerName: customer.name });
      await send(chatId, `👤 تم اختيار *${customer.name}*.\n\n📍 اختر مكان تنفيذ الصيانة.`, maintenancePlaceActions());
      return;
    }
    await setConversation(chatId, "idle");
    await send(chatId, `👤 *${customer.name}*\n📱 ${customer.phoneNormalized}\n\nماذا تريد أن تفعل؟`, await customerActionsWithWhatsApp(customer));
    return;
  }
  const selectedCustomer = /^maintenance\.customer\.(\d+)$/.exec(action);
  if (selectedCustomer) {
    const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
    const customerId = Number(selectedCustomer[1]);
    const latestDevice = (await db.select({ id: devices.id, displayName: devices.displayName }).from(devices).where(and(eq(devices.customerId, customerId), eq(devices.status, "active"))).orderBy(desc(devices.installedAt), desc(devices.createdAt)).limit(1))[0];
    await setConversation(chatId, "maintenance.place", { customerId, deviceId: latestDevice?.id, deviceName: latestDevice?.displayName });
    await send(chatId, latestDevice ? `🔧 سيتم ربط الصيانة بالجهاز *${latestDevice.displayName}*.\n\n📍 اختر مكان تنفيذ الصيانة. ستُنشأ مسودة فقط بعد اختيارك.` : "📍 اختر مكان تنفيذ الصيانة. ستُنشأ مسودة فقط بعد اختيارك.", maintenancePlaceActions());
    return;
  }
  if (action === "maintenance.place.home" || action === "maintenance.place.shop") {
    const current = await conversation(chatId);
    const customerId = Number(current.context.customerId);
    if (!customerId || current.state !== "maintenance.place") { await send(chatId, "⚠️ انتهت خطوة الصيانة. ابدأها مرة أخرى من القائمة.", true); return; }
    const job = await createMaintenanceDraft({ customerId, deviceId: Number.isInteger(Number(current.context.deviceId)) ? Number(current.context.deviceId) : undefined, createdByUserId: userId, servicePlace: action.endsWith("home") ? "home" : "shop" });
    await setConversation(chatId, "maintenance.panel", { maintenanceExternalId: job.externalId, displayNumber: job.displayNumber });
    await sendMaintenancePanel(chatId, job.externalId, `✅ تم فتح *${job.displayNumber ?? "مسودة الصيانة"}*.`);
    return;
  }
  if (action === "maintenance.media") {
    try {
      const { maintenanceExternalId } = await maintenanceContext(chatId);
      await setConversation(chatId, "maintenance.media.choose", { maintenanceExternalId });
      await send(chatId, "📎 *الموقع والمرفقات اختيارية*\n\nحدد موقع الزيارة، أو اختر صورة الفلتر أو فاتورة PDF. تُغلق هذه اللوحة تلقائياً بعد كل خطوة ويمكنك فتحها مجدداً من لوحة الصيانة.", optionalMaintenanceMediaActions());
    } catch (error) { await send(chatId, `⚠️ ${error instanceof Error ? error.message : "تعذر فتح المرفقات"}`, true); }
    return;
  }
  if (action === "maintenance.summary") {
    try { const { current, maintenanceExternalId } = await maintenanceContext(chatId); await setConversation(chatId, "maintenance.panel", { maintenanceExternalId }); if (current.state.startsWith("maintenance.media.")) await send(chatId, "⌨️ تم إغلاق لوحة المرفقات قبل فتح الملخص.", REMOVE_REPLY_KEYBOARD); await sendMaintenancePanel(chatId, maintenanceExternalId); } catch (error) { await send(chatId, `⚠️ ${error instanceof Error ? error.message : "تعذر فتح ملخص الصيانة"}`, true); }
    return;
  }
  if (action === "maintenance.labor") {
    try { const { maintenanceExternalId } = await maintenanceContext(chatId); await setConversation(chatId, "maintenance.labor.currency", { maintenanceExternalId }); await send(chatId, "💵 *تسجيل أجور خدمة*\n\nاختر العملة أولاً. تستطيع تكرار العملية لإضافة أجور بالدولار والليرة بشكل مستقل.", maintenanceLaborCurrencyActions()); } catch (error) { await send(chatId, `⚠️ ${error instanceof Error ? error.message : "تعذر فتح الأجور"}`, true); }
    return;
  }
  if (action === "maintenance.labor.currency.USD" || action === "maintenance.labor.currency.SYP") {
    const current = await conversation(chatId); const maintenanceExternalId = String(current.context.maintenanceExternalId ?? "");
    if (current.state !== "maintenance.labor.currency" || !maintenanceExternalId) { await send(chatId, "⚠️ انتهت خطوة الأجور. افتح لوحة الصيانة من جديد.", true); return; }
    const currency = action.endsWith("USD") ? "USD" : "SYP";
    await setConversation(chatId, "maintenance.labor.amount", { maintenanceExternalId, currency });
    await send(chatId, `💵 أرسل مبلغ *أجور ${currency === "USD" ? "المعاينة أو الإصلاح بالدولار" : "المعاينة أو الإصلاح بالليرة السورية"}*.\n\nمثال: ${currency === "USD" ? "15" : "150000"}`, BACK_TO_MENU);
    return;
  }
  if (action === "maintenance.part") {
    try { const { maintenanceExternalId } = await maintenanceContext(chatId); await setConversation(chatId, "maintenance.part.search", { maintenanceExternalId }); await send(chatId, "🧰 *إضافة قطعة من المخزون*\n\nأرسل اسم القطعة أو رقمها التسلسلي أو الباركود. سأعرض النتائج المتاحة فقط، ولن يُخصم شيء الآن.", BACK_TO_MENU); } catch (error) { await send(chatId, `⚠️ ${error instanceof Error ? error.message : "تعذر فتح القطع"}`, true); }
    return;
  }
  const selectedProduct = /^maintenance\.part\.product\.(\d+)$/.exec(action);
  if (selectedProduct) {
    try { const { maintenanceExternalId } = await maintenanceContext(chatId); const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة"); const product = (await db.select({ id: products.id, name: products.name }).from(products).where(and(eq(products.id, Number(selectedProduct[1])), eq(products.status, "active"))).limit(1))[0]; if (!product) throw new Error("القطعة غير متاحة"); await setConversation(chatId, "maintenance.part.quantity", { maintenanceExternalId, productId: product.id, productName: product.name }); await send(chatId, `🧰 اخترت *${product.name}*.\n\nأرسل الكمية المطلوبة فقط، مثل: 1 أو 2.`, BACK_TO_MENU); } catch (error) { await send(chatId, `⚠️ ${error instanceof Error ? error.message : "تعذر اختيار القطعة"}`, true); }
    return;
  }
  const selectedUnit = /^maintenance\.part\.unit\.(\d+)$/.exec(action);
  if (selectedUnit) {
    try { const { maintenanceExternalId } = await maintenanceContext(chatId); const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة"); const unit = (await db.select({ id: inventoryUnits.id, productId: inventoryUnits.productId, serialNumber: inventoryUnits.serialNumber, productName: products.name }).from(inventoryUnits).innerJoin(products, eq(inventoryUnits.productId, products.id)).where(and(eq(inventoryUnits.id, Number(selectedUnit[1])), eq(inventoryUnits.status, "available"))).limit(1))[0]; if (!unit) throw new Error("هذه القطعة المتسلسلة لم تعد متاحة"); await addMaintenanceItem({ maintenanceExternalId, productId: unit.productId, inventoryUnitId: unit.id, description: `${unit.productName} · ${unit.serialNumber}`, quantity: 1, actorUserId: userId }); await setConversation(chatId, "maintenance.panel", { maintenanceExternalId }); await sendMaintenancePanel(chatId, maintenanceExternalId, `✅ أُضيفت القطعة المتسلسلة *${unit.serialNumber}* إلى المسودة.`); } catch (error) { await send(chatId, `⚠️ ${error instanceof Error ? error.message : "تعذر إضافة القطعة"}`, true); }
    return;
  }
  if (action === "maintenance.approve") {
    try { const { maintenanceExternalId } = await maintenanceContext(chatId); const summary = await maintenanceSummary(maintenanceExternalId); if (summary.job.status !== "draft" && summary.job.status !== "in_progress") { await send(chatId, "⚠️ هذه الصيانة ليست مسودة قابلة للاعتماد.", true); return; } await send(chatId, `⚠️ *تأكيد الاعتماد النهائي*\n\nسيُنشئ النظام فاتورة بقيمة *$${summary.totalUsd}* و *${summary.totalSyp} ل.س*، ويخصم فقط القطع التي أضفتها. لا يمكن التراجع بصمت بعد الاعتماد.`, maintenanceApproveActions()); } catch (error) { await send(chatId, `⚠️ ${error instanceof Error ? error.message : "تعذر تجهيز الاعتماد"}`, true); }
    return;
  }
  if (action === "maintenance.approve.confirm") {
    try { const { maintenanceExternalId } = await maintenanceContext(chatId); const result = await approveMaintenance({ maintenanceExternalId, actorUserId: userId }); await setConversation(chatId, "idle"); await send(chatId, "⌨️ تم إغلاق لوحة الموقع والمرفقات بعد اعتماد الفاتورة.", REMOVE_REPLY_KEYBOARD); await send(chatId, `✅ تم اعتماد الصيانة وإنشاء الفاتورة *${result.invoice.displayNumber}*.\n\nالقطع المضافة خُصمت الآن فقط.`, true); } catch (error) { await send(chatId, `⚠️ لم يتم الاعتماد: ${error instanceof Error ? error.message : "خطأ غير متوقع"}\n\nلم تُنشأ فاتورة ولم يُخصم شيء عند الفشل.`, maintenanceActions()); }
    return;
  }
  if (action === "payment.currency.USD" || action === "payment.currency.SYP") {
    const current = await conversation(chatId);
    if (current.state !== "payment.currency" || !current.context.invoiceExternalId) { await send(chatId, "⚠️ انتهت خطوة الدفعة. ابدأها مرة أخرى من القائمة.", true); return; }
    const currency = action.endsWith("USD") ? "USD" : "SYP";
    await setConversation(chatId, "payment.amount", { ...current.context, currency });
    await send(chatId, `💳 *تسجيل دفعة — 3 من 3*\n\nأرسل مبلغ الدفعة بـ ${currency === "USD" ? "الدولار" : "الليرة السورية"}.`, BACK_TO_MENU);
    return;
  }
  if (action === "expense.currency.USD" || action === "expense.currency.SYP") {
    const current = await conversation(chatId);
    if (current.state !== "expense.currency") { await send(chatId, "⚠️ انتهت خطوة اختيار عملة المصروف. ابدأها من القائمة.", true); return; }
    const currency = action.endsWith("USD") ? "USD" : "SYP";
    await setConversation(chatId, "expense.amount", { currency });
    await send(chatId, `💸 *تسجيل مصروف — 2 من 4*\n\nأرسل مبلغ المصروف بـ ${currency === "USD" ? "الدولار" : "الليرة السورية"}.`, BACK_TO_MENU);
    return;
  }
}

async function handleText(chatId: string, telegramUserId: string, actorUserId: number | undefined, text: string) {
  if (text === "/start" || text === "/menu") { await setConversation(chatId, "idle"); if (actorUserId) await send(chatId, "👋 *أهلاً بك في إدارة فلاتر RO*\n\nاختر الإجراء الذي تحتاجه الآن.", MENU); else { await send(chatId, "👋 أهلاً. للربط كمسؤول استخدم /verify ثم شارك جهة اتصالك الشخصية، أو استخدم /link مع رمز الربط الصادر من لوحة الإعدادات."); } return; }
  if (text === "📷 صورة الفلتر" || text === "📄 فاتورة ورقية") {
    try {
      const { maintenanceExternalId } = await maintenanceContext(chatId);
      const photo = text === "📷 صورة الفلتر";
      await setConversation(chatId, photo ? "maintenance.media.photo" : "maintenance.media.pdf", { maintenanceExternalId });
      await send(chatId, "⌨️ تم إغلاق لوحة الاختيار؛ أرسل الملف الآن أو استخدم /cancel للرجوع.", REMOVE_REPLY_KEYBOARD);
      await send(chatId, photo ? "📷 أرسل الآن صورة الفلتر مباشرة. سيجري ربطها بمسودة الصيانة الحالية." : "📄 أرسل الآن ملف الفاتورة الورقية بصيغة PDF فقط وبحجم لا يتجاوز 5 ميغابايت.", BACK_TO_MENU);
    } catch (error) { await send(chatId, `⚠️ ${error instanceof Error ? error.message : "تعذر فتح خطوة المرفق"}`, true); }
    return;
  }
  if (text === "⏭ تخطي الموقع" || text === "⏭ تخطي المرفقات") {
    try { const { maintenanceExternalId } = await maintenanceContext(chatId); await closeMaintenanceMediaStep(chatId, maintenanceExternalId, "✅ تم تخطي الخطوة الاختيارية."); }
    catch { await setConversation(chatId, "idle"); await send(chatId, "⌨️ تم إغلاق لوحة قديمة غير مرتبطة بمسودة مفتوحة.", REMOVE_REPLY_KEYBOARD); await send(chatId, "🏠 يمكنك البدء من القائمة الرئيسية.", true); }
    return;
  }
  if (text === "/cancel") { await setConversation(chatId, "idle"); await send(chatId, "⌨️ تم إغلاق لوحة الخطوة الحالية.", REMOVE_REPLY_KEYBOARD); await send(chatId, "✖️ تم إلغاء الخطوة الحالية. يمكنك البدء من القائمة.", true); return; }
  if (text === "/verify") { if (actorUserId) { await send(chatId, "✅ حسابك مربوط بالفعل كمسؤول.", MENU); return; } if (await pairAdminTelegramId(chatId, telegramUserId)) { await send(chatId, "✅ تم ربطك تلقائياً عبر معرّف تيليجرام المعتمد.", MENU); return; } await requestAdminContact(chatId); return; }
  if (text.startsWith("/link ")) { const ok = await pair(chatId, telegramUserId, text.slice(6).trim()); if (ok) { await send(chatId, "✅ تم ربط حسابك بنجاح.\n\n🏠 *القائمة الرئيسية*\nاختر الإجراء اليومي الذي تريد تنفيذه.", MENU); } else await send(chatId, "⚠️ رمز الربط غير صحيح أو انتهت صلاحيته."); return; }
  if (!actorUserId) { await send(chatId, "🔒 هذا الحساب غير مرتبط بعد. استخدم /verify لمشاركة جهة اتصالك المعتمدة، أو /link رمز_الربط من لوحة الإعدادات."); return; }
  if (text === "/admins") { if (!canManageTelegramAdmins(await isTelegramOwner(chatId))) { await send(chatId, "🔒 فقط المسؤول المربوط يستطيع عرض أرقام المسؤولين."); return; } const phones = await approvedAdminPhones(); await send(chatId, phones.length ? `👥 *الأرقام الإدارية المعتمدة*\n\n${phones.map(phone => `• ${phone}`).join("\n")}\n\nللتعديل: /admin_add رقم أو /admin_remove رقم` : "⚠️ لا توجد أرقام إدارية معتمدة."); return; }
  if (text.startsWith("/admin_add ") || text.startsWith("/admin_remove ")) { if (!canManageTelegramAdmins(await isTelegramOwner(chatId))) { await send(chatId, "🔒 لا تملك صلاحية تعديل قائمة المسؤولين."); return; } const adding = text.startsWith("/admin_add "); const phone = normalizePhone(text.slice(adding ? 11 : 14).trim()); if (!phone) { await send(chatId, adding ? "استخدم: /admin_add رقم_الهاتف" : "استخدم: /admin_remove رقم_الهاتف"); return; } const current = await approvedAdminPhones(); const next = adding ? current.concat(phone) : current.filter(item => item !== phone); const values = await updateApprovedAdminPhones(next, actorUserId); await send(chatId, adding ? `✅ تمت إضافة الرقم الإداري. العدد الحالي: ${values.length}.` : `✅ تمت إزالة الرقم الإداري. العدد الحالي: ${values.length}.`); return; }
  if (text === "/help") { await send(chatId, formatHelpMessage(), true); return; }
  if (text === "/critical") { await sendRoFollowUpDevices(chatId); return; }
  if (text.startsWith("/filter ")) { const reference = text.slice(8).trim(); if (!reference) { await send(chatId, "استخدم: /filter رقم_الهاتف أو RO-XXXX"); return; } await sendRoFilterStatus(chatId, reference); return; }
  if (text.startsWith("/approve ")) { const externalId = text.slice(9).trim(); if (!externalId) { await send(chatId, "استخدم: /approve رمز_الصيانة"); return; } const result = await approveMaintenance({ maintenanceExternalId: externalId, actorUserId }); await setConversation(chatId, "idle"); await send(chatId, "⌨️ تم إغلاق لوحة الخطوة السابقة بعد الاعتماد.", REMOVE_REPLY_KEYBOARD); await send(chatId, `✅ تم اعتماد الصيانة وإنشاء الفاتورة *${result.invoice.displayNumber}*.`, true); return; }
  if (text.startsWith("/payment ")) { const [, invoiceExternalId, currency, amount] = text.split(/\s+/); if (!invoiceExternalId || (currency !== "USD" && currency !== "SYP") || !Number(amount)) { await send(chatId, "استخدم: /payment رمز_الفاتورة USD|SYP المبلغ"); return; } await recordPayment({ invoiceExternalId, currency, amount: Number(amount), actorUserId }); await send(chatId, "✅ تم تسجيل الدفعة وحركة الصندوق.", true); return; }
  if (text.startsWith("/purchase ")) { const [, productId, quantity, unitCostUsd] = text.split(/\s+/); if (!Number(productId) || !Number(quantity) || Number(quantity) <= 0) { await send(chatId, "استخدم: /purchase معرف_الصنف الكمية تكلفة_USD"); return; } const purchase = await receiveSimplePurchase({ productId: Number(productId), quantity: Number(quantity), unitCostUsd: unitCostUsd ? Number(unitCostUsd) : undefined, actorUserId }); await send(chatId, `✅ تم استلام الشراء *${purchase.displayNumber}* وزيادة الرصيد.`, true); return; }
  if (text.startsWith("/reset ")) { const ok = await confirmBusinessReset(chatId, actorUserId, text.slice(7).trim()); await send(chatId, ok ? "✅ تم تصفير بيانات الأعمال بنجاح. بقيت حسابات المسؤولين والإعدادات وسجل التدقيق محفوظة." : "⚠️ رمز التصفير غير صحيح أو انتهت صلاحيته. لم تُحذف أي بيانات.", true); return; }
  const current = await conversation(chatId);
  if (current.state === "filter.search") { await setConversation(chatId, "idle"); await sendRoFilterStatus(chatId, text); return; }
  if (current.state === "appointment.phone") {
    const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
    const customer = (await db.select().from(customers).where(and(eq(customers.phoneNormalized, normalizePhone(text)), eq(customers.status, "active"))).limit(1))[0];
    if (!customer) { await send(chatId, "⚠️ لم أعثر على زبون بهذا الرقم. أضفه أولاً ثم أعد إنشاء الموعد.", BACK_TO_MENU); return; }
    await setConversation(chatId, "appointment.datetime", { customerId: customer.id, customerName: customer.name });
    await send(chatId, `👤 الزبون: *${customer.name}*\n\n📅 *موعد متابعة جديد — 2 من 3*\nأرسل التاريخ والوقت بهذه الصيغة: *2026-09-15 10:30*\n\nيمكنك إرسال التاريخ فقط مثل *2026-09-15* وسيُضبط الوقت إلى 09:00.`, BACK_TO_MENU);
    return;
  }
  if (current.state === "appointment.datetime") {
    const scheduledAt = parseTelegramAppointmentDateTime(text);
    if (!scheduledAt) { await send(chatId, "⚠️ الصيغة غير صحيحة. استخدم مثلاً: 2026-09-15 10:30 أو 2026-09-15.", BACK_TO_MENU); return; }
    await setConversation(chatId, "appointment.description", { ...current.context, scheduledAt: scheduledAt.toISOString() });
    await send(chatId, "📝 *موعد متابعة جديد — 3 من 3*\n\nأرسل وصفاً اختيارياً، مثل: تبديل فلاتر أو فحص TDS. أو اضغط «بدون وصف» للحفظ مباشرة.", appointmentDescriptionActions());
    return;
  }
  if (current.state === "appointment.description") {
    const customerId = Number(current.context.customerId); const scheduledAt = new Date(String(current.context.scheduledAt ?? ""));
    if (!customerId || Number.isNaN(scheduledAt.getTime())) { await setConversation(chatId, "idle"); await send(chatId, "⚠️ انتهت بيانات الموعد. ابدأ موعداً جديداً من القائمة.", true); return; }
    const notesInternal = text === "⏭ بدون وصف" ? undefined : text.trim() || undefined;
    const appointment = await createAppointment({ customerId, scheduledAt, serviceType: "متابعة فلتر RO", notesInternal, actorUserId });
    await setConversation(chatId, "idle");
    await send(chatId, "✅ تم حفظ الموعد.", REMOVE_REPLY_KEYBOARD);
    await send(chatId, `📅 *موعد متابعة جديد*\n👤 ${String(current.context.customerName ?? "زبون")}\n🕒 ${scheduledAt.toLocaleString("ar-SY")}\n🧾 الحالة: بانتظار التأكيد\n🔖 ${appointment.externalId}`, true);
    return;
  }
  if (current.state === "project.phone") {
    const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
    const customer = (await db.select().from(customers).where(and(eq(customers.phoneNormalized, normalizePhone(text)), eq(customers.status, "active"))).limit(1))[0];
    if (!customer) { await setConversation(chatId, "project.name", { phone: text }); await send(chatId, "👤 هذا الرقم غير مسجل. أرسل اسم الزبون فقط وسأحفظه وأتابع إنشاء المشروع.", BACK_TO_MENU); return; }
    await setConversation(chatId, "project.specs", { customerId: customer.id, customerName: customer.name });
    await send(chatId, `🏭 الزبون: *${customer.name}*\n\n*مشروع محطة صناعية — 2 من 2*\nأرسل: *مصدر المياه | الإنتاج بالساعة | ساعات التشغيل/يوم | العرض USD | العرض SYP*\n\nمثال: بئر | 2000 | 10 | 4500 | 60000000\nكل الحقول اختيارية؛ أرسل «تخطي» لإنشاء مشروع بلا مواصفات أو عرض.`, BACK_TO_MENU);
    return;
  }
  if (current.state === "project.name") {
    const name = text.trim(); const phone = String(current.context.phone ?? "");
    if (!name || !phone) { await send(chatId, "⚠️ أرسل اسم الزبون لإكمال المشروع، أو استخدم /cancel.", BACK_TO_MENU); return; }
    const created = await createCustomer({ name, phone, createdByUserId: actorUserId, allowDuplicate: false, deviceId: `telegram:${chatId}` });
    const customer = created.customer ?? created.duplicate; if (!customer) throw new Error("تعذر حفظ الزبون للمشروع");
    await setConversation(chatId, "project.specs", { customerId: customer.id, customerName: customer.name });
    await send(chatId, `🏭 تم حفظ *${customer.name}*.\n\nأرسل: *مصدر المياه | الإنتاج بالساعة | ساعات التشغيل/يوم | العرض USD | العرض SYP*\nأو أرسل «تخطي» لإنشاء مشروع بلا مواصفات أو عرض.`, BACK_TO_MENU);
    return;
  }
  if (current.state === "project.specs") {
    const customerId = Number(current.context.customerId); const specs = text === "تخطي" || text === "⏭ تخطي" ? {} : parseTelegramProjectSpecs(text);
    if (!customerId || specs === null) { await send(chatId, "⚠️ استخدم أرقاماً موجبة أو صفراً، وافصل الحقول بعلامة |. أو أرسل تخطي.", BACK_TO_MENU); return; }
    const project = await createIndustrialProject({ customerId, ...specs, actorUserId });
    await setConversation(chatId, "idle");
    await send(chatId, `✅ تم إنشاء مشروع محطة صناعية *${project.displayNumber}* للزبون *${String(current.context.customerName ?? "")}*.\n\n💰 عرض USD: $${project.quotedUsd}\n🇸🇾 عرض SYP: ${project.quotedSyp} ل.س\n\nيمكنك إدارة المكونات والسحب المرحلي والتصنيع من لوحة المشاريع أو من القائمة لاحقاً.`, true);
    return;
  }
  if (current.state === "product.name") {
    const name = text === "⏭ تخطي الاسم" ? undefined : text.trim() || undefined;
    await setConversation(chatId, "product.details", { name });
    await send(chatId, "📦 *صنف مخزون جديد — 2 من 2*\n\nأرسل: *سعر البيع USD | سعر البيع SYP | تكلفة USD | تكلفة SYP | مدة التبديل بالأشهر*\n\nمثال: 25 | 350000 | 18 | 250000 | 6\nكل الأرقام اختيارية؛ اكتب 0 عند غياب قيمة، واترك المدة فارغة إن لم تنطبق.", BACK_TO_MENU);
    return;
  }
  if (current.state === "product.details") {
    const details = parseTelegramProductDetails(text);
    if (!details) { await send(chatId, "⚠️ استخدم أرقاماً موجبة أو صفراً فقط، والمدة عدداً صحيحاً موجباً عند إدخالها. مثال: 25 | 350000 | 18 | 250000 | 6.", BACK_TO_MENU); return; }
    const name = typeof current.context.name === "string" ? current.context.name : undefined;
    const product = await createProduct({ name, pricingMethod: "independent", ...details, actorUserId });
    await setConversation(chatId, "idle");
    await send(chatId, `✅ تم إنشاء الصنف *${product.name}*.\n\n🔖 QR: ${product.qrCode}\n💵 بيع: $${product.salePriceUsd} · ${product.salePriceSyp} ل.س\n${name ? "🟢 الحالة: نشط" : "🟡 الحالة: يحتاج مراجعة لأن الاسم تم تخطيه"}`, true);
    return;
  }
  if (current.state === "purchase.search") {
    const term = text.trim(); if (!term) { await send(chatId, "⚠️ أرسل اسم الصنف أو الباركود، أو استخدم /cancel.", BACK_TO_MENU); return; }
    const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
    const rows = await db.select({ id: products.id, name: products.name, barcode: products.barcode }).from(products).where(and(eq(products.status, "active"), or(like(products.name, `%${term}%`), eq(products.barcode, term)))).limit(10);
    if (!rows.length) { await send(chatId, "⚠️ لا يوجد صنف نشط بهذا الاسم أو الباركود. جرّب كلمة أخرى أو أضف الصنف من لوحة المخزون.", BACK_TO_MENU); return; }
    await setConversation(chatId, "purchase.search.results");
    await send(chatId, "📦 *نتائج الأصناف*\n\nاختر الصنف الذي استلمته.", { inline_keyboard: rows.map(row => [{ text: row.barcode ? `${row.name} · ${row.barcode}` : row.name, callback_data: `purchase.product.${row.id}` }]).concat([[{ text: "🏠 القائمة", callback_data: "menu" }]]) });
    return;
  }
  if (current.state === "purchase.details") {
    const values = parseTelegramPurchaseDetails(text); const productId = Number(current.context.productId);
    if (!values || !productId) { await send(chatId, "⚠️ استخدم الصيغة: الكمية | تكلفة القطعة USD | تكلفة القطعة SYP. مثال: 5 | 18.5 | 250000.", BACK_TO_MENU); return; }
    const purchase = await receiveSimplePurchase({ productId, ...values, actorUserId });
    await setConversation(chatId, "idle");
    await send(chatId, `✅ تم استلام شراء *${purchase.displayNumber}* للصنف *${String(current.context.productName ?? "")}*.\n\n📦 الكمية: ${values.quantity}\n💵 تكلفة القطعة: $${values.unitCostUsd} · ${values.unitCostSyp} ل.س`, true);
    return;
  }
  if (current.state === "sale.ro.specs") {
    const specs = text === "تخطي" || text === "⏭ تخطي" ? {} : parseRoSaleSpecs(text);
    await setConversation(chatId, "sale.ro.notes", { ...current.context, ...specs });
    await send(chatId, "📝 أرسل وصفاً فنياً اختيارياً للفلتر أو التركيب (مثال: ضغط المضخة، نوع الخزان، ملاحظات خاصة)، أو اختر التخطي.", roSaleNotesActions());
    return;
  }
  if (current.state === "sale.ro.notes") {
    const technicalNotes = text === "⏭ تخطي الوصف الفني" ? undefined : text.trim() || undefined;
    await setConversation(chatId, "sale.ro.pricing", { ...current.context, technicalNotes });
    await send(chatId, "💰 *سعر الفلتر الجديد*\n\nاختر زر USD أو SYP لإدخال سعر كل عملة مستقلاً، ثم اضغط متابعة لاختيار الفلتر.", roSalePricingActions({ ...current.context, technicalNotes }));
    return;
  }
  if (current.state === "sale.ro.pricing") {
    const pricing = parseTelegramCurrencyPair(text);
    if (!pricing || !text.includes("|")) { await send(chatId, "⚠️ اختر زر USD أو SYP لإدخال السعر. ما زالت صيغة USD | SYP مدعومة للتوافق فقط.", roSalePricingActions(current.context)); return; }
    await setConversation(chatId, "sale.ro.stock.choice", { ...current.context, saleUsd: pricing.usd, saleSyp: pricing.syp, salePriceCurrencies: ["USD", "SYP"] });
    await send(chatId, "📦 هل الفلتر الذي بعته موجود في المخزون؟\n\nاختياره من المخزون يضمن خصمه *عند اعتماد الفاتورة فقط*. البند اليدوي لا يخصم أي مخزون.", roSaleStockActions());
    return;
  }
  if (current.state === "sale.ro.pricing.amount") {
    const amount = Number(text.replace(/,/g, ".").trim()); const currency = current.context.currency === "USD" || current.context.currency === "SYP" ? current.context.currency : undefined;
    if (!currency || !Number.isFinite(amount) || amount < 0) { await send(chatId, "⚠️ أرسل مبلغاً موجباً أو صفراً فقط.", BACK_TO_MENU); return; }
    const salePriceCurrencies = Array.from(new Set([...(Array.isArray(current.context.salePriceCurrencies) ? current.context.salePriceCurrencies.filter((value): value is string => value === "USD" || value === "SYP") : []), currency]));
    const nextContext = { ...current.context, saleUsd: currency === "USD" ? amount : Number(current.context.saleUsd ?? 0), saleSyp: currency === "SYP" ? amount : Number(current.context.saleSyp ?? 0), salePriceCurrencies };
    await setConversation(chatId, "sale.ro.pricing", nextContext);
    await send(chatId, `✅ حُفظ سعر ${currency === "USD" ? "الدولار" : "الليرة السورية"}. يمكنك إدخال العملة الأخرى أو المتابعة.`, roSalePricingActions(nextContext));
    return;
  }
  if (current.state === "sale.ro.stock.search") {
    const term = text.trim(); if (!term) { await send(chatId, "⚠️ أرسل اسم فلتر RO أو باركوده، أو استخدم /cancel.", BACK_TO_MENU); return; }
    const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
    const rows = await db.select({ id: products.id, name: products.name, barcode: products.barcode }).from(products).where(and(eq(products.status, "active"), or(like(products.name, `%${term}%`), eq(products.barcode, term), eq(products.qrCode, term)))).limit(10);
    if (!rows.length) { await send(chatId, "⚠️ لا يوجد فلتر نشط بهذا الاسم أو الباركود. جرّب كلمة أخرى، أو اختر البند اليدوي من جديد.", BACK_TO_MENU); return; }
    await setConversation(chatId, "sale.ro.stock.results", current.context);
    await send(chatId, "📦 *اختر فلتر المخزون*\n\nسيُطبق السعر الذي أدخلته أنت لهذه الفاتورة، ويُخصم الصنف فقط بعد الاعتماد.", { inline_keyboard: rows.map(row => [{ text: row.barcode ? `${row.name} · ${row.barcode}` : row.name, callback_data: `sale.ro.product.${row.id}` }]).concat([[{ text: "✖️ إلغاء", callback_data: "menu" }]]) });
    return;
  }
  if (current.state === "sale.ro.installation") {
    const fees = parseTelegramCurrencyPair(text);
    if (!fees || !text.includes("|")) { await send(chatId, "⚠️ اختر زر USD أو SYP لإدخال الأجور، أو اختر التركيب المجاني.", roSaleInstallationCurrencyActions(current.context)); return; }
    await setConversation(chatId, "sale.ro.followup", { ...current.context, installationUsd: fees.usd, installationSyp: fees.syp });
    await send(chatId, "🗓️ اختر وقت أول متابعة من تاريخ البيع أو التركيب. سيُنشأ موعد متابعة حقيقي مرتبط بالزبون والجهاز.", roSaleFollowUpActions());
    return;
  }
  if (current.state === "sale.ro.installation.amount") {
    const amount = Number(text.replace(/,/g, ".").trim()); const currency = current.context.currency === "USD" || current.context.currency === "SYP" ? current.context.currency : undefined;
    if (!currency || !Number.isFinite(amount) || amount < 0) { await send(chatId, "⚠️ أرسل مبلغاً موجباً أو صفراً فقط.", BACK_TO_MENU); return; }
    const installationCurrencies = Array.from(new Set([...(Array.isArray(current.context.installationCurrencies) ? current.context.installationCurrencies.filter((value): value is string => value === "USD" || value === "SYP") : []), currency]));
    const nextContext = { ...current.context, installationUsd: currency === "USD" ? amount : Number(current.context.installationUsd ?? 0), installationSyp: currency === "SYP" ? amount : Number(current.context.installationSyp ?? 0), installationCurrencies };
    await setConversation(chatId, "sale.ro.installation", nextContext);
    await send(chatId, `✅ حُفظت أجور ${currency === "USD" ? "الدولار" : "الليرة السورية"}. يمكنك إدخال العملة الأخرى أو متابعة فترة المتابعة.`, roSaleInstallationCurrencyActions(nextContext));
    return;
  }
  if (current.state === "payment.invoice") {
    const reference = text.trim();
    const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
    const invoice = (await db.select({ externalId: invoices.externalId, displayNumber: invoices.displayNumber, totalUsd: invoices.totalUsd, totalSyp: invoices.totalSyp, paidUsd: invoices.paidUsd, paidSyp: invoices.paidSyp })
      .from(invoices)
      .where(and(eq(invoices.status, "approved"), or(eq(invoices.externalId, reference), eq(invoices.displayNumber, reference))))
      .limit(1))[0];
    if (!invoice) { await send(chatId, "⚠️ لم أعثر على فاتورة معتمدة بهذا الرقم. راجعه أو استخدم /cancel للإلغاء.", BACK_TO_MENU); return; }
    await setConversation(chatId, "payment.currency", { invoiceExternalId: invoice.externalId, displayNumber: invoice.displayNumber });
    await send(chatId, `🧾 الفاتورة *${invoice.displayNumber}*\nالمستحق بالدولار: *$${Number(invoice.totalUsd) - Number(invoice.paidUsd)}*\nالمستحق بالليرة: *${Number(invoice.totalSyp) - Number(invoice.paidSyp)} ل.س*\n\nاختر عملة الدفعة.`, paymentCurrencyActions());
    return;
  }
  if (current.state === "payment.amount") {
    const amount = Number(text.replace(/,/g, ".").trim());
    const invoiceExternalId = String(current.context.invoiceExternalId ?? "");
    const currency = current.context.currency === "USD" || current.context.currency === "SYP" ? current.context.currency : undefined;
    if (!invoiceExternalId || !currency || !Number.isFinite(amount) || amount <= 0) { await send(chatId, "⚠️ أرسل مبلغاً موجباً فقط، مثل: 25 أو 150000. أو استخدم /cancel للإلغاء.", BACK_TO_MENU); return; }
    await recordPayment({ invoiceExternalId, currency, amount, actorUserId });
    await setConversation(chatId, "idle");
    await send(chatId, `✅ تم تسجيل دفعة *${amount} ${currency}* للفاتورة *${String(current.context.displayNumber ?? "")}* وحركة الصندوق.`, true);
    return;
  }
  if (current.state === "expense.amount") {
    const amount = Number(text.replace(/,/g, ".").trim()); const currency = current.context.currency === "USD" || current.context.currency === "SYP" ? current.context.currency : undefined;
    if (!currency || !Number.isFinite(amount) || amount <= 0) { await send(chatId, "⚠️ أرسل مبلغاً موجباً فقط، مثل: 25 أو 150000.", BACK_TO_MENU); return; }
    await setConversation(chatId, "expense.category", { currency, amount });
    await send(chatId, "💸 *تسجيل مصروف — 3 من 4*\n\nأرسل فئة المصروف، مثل: نقل أو إيجار أو صيانة. أو اضغط «بند مخصص» للتخطي.", expenseCategorySkipActions());
    return;
  }
  if (current.state === "expense.category") {
    const category = text === "⏭ بند مخصص" ? "بند مخصص" : text.trim();
    if (!category) { await send(chatId, "⚠️ أرسل فئة المصروف أو استخدم زر بند مخصص.", expenseCategorySkipActions()); return; }
    await setConversation(chatId, "expense.description", { ...current.context, category });
    await send(chatId, "📝 *تسجيل مصروف — 4 من 4*\n\nأرسل وصفاً اختيارياً للمصروف، أو اضغط «بدون وصف» للحفظ.", expenseDescriptionSkipActions());
    return;
  }
  if (current.state === "expense.description") {
    const currency = current.context.currency === "USD" || current.context.currency === "SYP" ? current.context.currency : undefined; const amount = Number(current.context.amount); const category = String(current.context.category ?? "بند مخصص");
    if (!currency || !Number.isFinite(amount) || amount <= 0) { await setConversation(chatId, "idle"); await send(chatId, "⚠️ انتهت بيانات المصروف. ابدأه من القائمة من جديد.", true); return; }
    const description = text === "⏭ بدون وصف" ? undefined : text.trim() || undefined;
    const expenseExternalId = await recordExpense({ category, currency, amount, description, actorUserId });
    await setConversation(chatId, "idle");
    await send(chatId, "✅ تم تسجيل المصروف.", REMOVE_REPLY_KEYBOARD);
    await send(chatId, `💸 *مصروف تشغيلي*\n🏷️ ${category}\n💰 ${amount} ${currency}${currency === "SYP" ? " (يُطبق تقريب الليرة المحفوظ)" : ""}\n🔖 ${expenseExternalId}`, true);
    return;
  }
  if (current.state === "invoices.phone") {
    const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
    const customer = (await db.select().from(customers).where(and(eq(customers.phoneNormalized, normalizePhone(text)), eq(customers.status, "active"))).limit(1))[0];
    if (!customer) { await send(chatId, "⚠️ لم أعثر على زبون بهذا الرقم. راجعه أو استخدم /cancel.", BACK_TO_MENU); return; }
    const rows = await db.select({ externalId: invoices.externalId, displayNumber: invoices.displayNumber, totalUsd: invoices.totalUsd, totalSyp: invoices.totalSyp, createdAt: invoices.createdAt }).from(invoices).where(eq(invoices.customerId, customer.id)).orderBy(desc(invoices.createdAt)).limit(20);
    if (!rows.length) { await send(chatId, `📜 لا توجد فواتير مسجلة للزبون *${customer.name}* حتى الآن.`, true); return; }
    await setConversation(chatId, "idle");
    await send(chatId, `📜 *فواتير ${customer.name}*\n\nاختر فاتورة لعرض تفاصيلها.`, { inline_keyboard: rows.map(row => [{ text: `${row.displayNumber} · ${new Date(row.createdAt).toLocaleDateString("ar-SY")} · $${row.totalUsd} / ${row.totalSyp} ل.س`, callback_data: `invoice.view.${row.externalId}` }]).concat([[{ text: "🏠 القائمة", callback_data: "menu" }]]) });
    return;
  }
  if (current.state === "maintenance.labor.amount") {
    const amount = Number(text.replace(/,/g, ".").trim()); const maintenanceExternalId = String(current.context.maintenanceExternalId ?? ""); const currency = current.context.currency === "USD" || current.context.currency === "SYP" ? current.context.currency : undefined;
    if (!maintenanceExternalId || !currency || !Number.isFinite(amount) || amount < 0) { await send(chatId, "⚠️ أرسل مبلغ الأجور رقماً موجباً أو صفراً، مثل: 15 أو 150000.", BACK_TO_MENU); return; }
    try { const summary = await maintenanceSummary(maintenanceExternalId); await updateMaintenanceLabor({ maintenanceExternalId, laborUsd: currency === "USD" ? amount : Number(summary.job.laborUsd), laborSyp: currency === "SYP" ? amount : Number(summary.job.laborSyp), actorUserId }); await setConversation(chatId, "maintenance.panel", { maintenanceExternalId }); await sendMaintenancePanel(chatId, maintenanceExternalId, "✅ تم حفظ أجور الخدمة في المسودة."); } catch (error) { await send(chatId, `⚠️ ${error instanceof Error ? error.message : "تعذر حفظ الأجور"}`, true); }
    return;
  }
  if (current.state === "maintenance.part.search") {
    const term = text.trim(); const maintenanceExternalId = String(current.context.maintenanceExternalId ?? "");
    if (!term || !maintenanceExternalId) { await send(chatId, "⚠️ أرسل اسم قطعة أو رقمها التسلسلي، أو استخدم /cancel.", BACK_TO_MENU); return; }
    try { const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة"); const filter = or(like(products.name, `%${term}%`), eq(products.barcode, term), eq(products.qrCode, term)); const unitFilter = or(like(inventoryUnits.serialNumber, `%${term}%`), like(products.name, `%${term}%`)); const [productRows, unitRows] = await Promise.all([db.select({ id: products.id, name: products.name }).from(products).where(and(eq(products.status, "active"), filter)).limit(6), db.select({ id: inventoryUnits.id, productName: products.name, serialNumber: inventoryUnits.serialNumber }).from(inventoryUnits).innerJoin(products, eq(inventoryUnits.productId, products.id)).where(and(eq(inventoryUnits.status, "available"), eq(products.status, "active"), unitFilter)).limit(6)]); if (!productRows.length && !unitRows.length) { await send(chatId, "⚠️ لا توجد قطعة متاحة بهذا الاسم أو الرقم. جرّب كلمة أخرى أو /cancel.", BACK_TO_MENU); return; } await setConversation(chatId, "maintenance.part.results", { maintenanceExternalId }); await send(chatId, "🔎 *نتائج القطع المتاحة*\n\nاختر قطعة متسلسلة بالرقم، أو اختر الصنف ثم أدخل الكمية.", maintenancePartResultsActions({ products: productRows, units: unitRows })); } catch (error) { await send(chatId, `⚠️ ${error instanceof Error ? error.message : "تعذر البحث في المخزون"}`, true); }
    return;
  }
  if (current.state === "maintenance.part.quantity") {
    const quantity = Number(text.replace(/,/g, ".").trim()); const maintenanceExternalId = String(current.context.maintenanceExternalId ?? ""); const productId = Number(current.context.productId); const productName = String(current.context.productName ?? "قطعة");
    if (!maintenanceExternalId || !productId || !Number.isFinite(quantity) || quantity <= 0) { await send(chatId, "⚠️ أرسل كمية موجبة فقط، مثل: 1 أو 2.", BACK_TO_MENU); return; }
    try { await addMaintenanceItem({ maintenanceExternalId, productId, description: productName, quantity, actorUserId }); await setConversation(chatId, "maintenance.panel", { maintenanceExternalId }); await sendMaintenancePanel(chatId, maintenanceExternalId, `✅ أُضيفت *${productName}* بكمية ${quantity} إلى المسودة.`); } catch (error) { await send(chatId, `⚠️ ${error instanceof Error ? error.message : "تعذر إضافة القطعة"}`, true); }
    return;
  }
  if (current.state === "customer.name") { const name = text.trim(); if (!name) { await send(chatId, "⚠️ أرسل اسم الزبون أولاً، أو استخدم /cancel للإلغاء.", BACK_TO_MENU); return; } await setConversation(chatId, "customer.phone", { name }); await send(chatId, "📱 *زبون جديد — 2 من 2*\n\nأرسل رقم الهاتف. هذا هو الحقل الإلزامي الأخير.", BACK_TO_MENU); return; }
  if (current.state === "maintenance.name") { const name = text.trim(); const phone = String(current.context.phone ?? ""); if (!name || !phone) { await send(chatId, "⚠️ أرسل اسم الزبون لإكمال الصيانة، أو استخدم /cancel للإلغاء.", BACK_TO_MENU); return; } const created = await createCustomer({ name, phone, createdByUserId: actorUserId, allowDuplicate: false, deviceId: `telegram:${chatId}` }); const customer = created.customer ?? created.duplicate; if (!customer) throw new Error("تعذر حفظ الزبون للصيانة"); await setConversation(chatId, "idle"); await send(chatId, `✅ تم حفظ *${customer.name}*.\n\nماذا تريد أن تفعل الآن؟ يمكنك بدء الصيانة أو بيع/تركيب RO أو الاكتفاء بالحفظ.`, await customerActionsWithWhatsApp(customer)); return; }
  if (current.state === "customer.phone") { const name = String(current.context.name ?? ""); const created = await createCustomer({ name, phone: text, createdByUserId: actorUserId, allowDuplicate: false, deviceId: `telegram:${chatId}` }); await setConversation(chatId, "idle"); const customer = created.duplicate ?? created.customer; if (!customer) throw new Error("تعذر حفظ الزبون"); await send(chatId, created.duplicate ? `⚠️ الرقم مسجل سابقاً للزبون *${customer.name}*.\n\nلن ننشئ نسخة مكررة. ماذا تريد أن تفعل؟` : `✅ تم حفظ الزبون *${customer.name}*.\n\nيمكنك إضافة الجهاز أو الموقع لاحقاً. ما الإجراء التالي؟`, await customerActionsWithWhatsApp(customer)); return; }
  if (current.state === "customer.search" || current.state === "maintenance.phone") {
    const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
    const query = text.trim(); const searchByPhone = /^\+?[0-9][0-9\s()-]{4,}$/.test(query);
    const rows = await db.select().from(customers).where(and(eq(customers.status, "active"), searchByPhone ? eq(customers.phoneNormalized, normalizePhone(query)) : like(customers.name, `%${query}%`))).limit(10);
    if (!rows.length) {
      if (current.state === "maintenance.phone" && searchByPhone) { await setConversation(chatId, "maintenance.name", { phone: query }); await send(chatId, "👤 هذا الرقم غير مسجل. أرسل *اسم الزبون فقط* وسأحفظه وأعرض لك إجراءات الزبون التالية.", BACK_TO_MENU); return; }
      const noResultText = searchByPhone ? "⚠️ لم أعثر على زبون بهذا الرقم." : `⚠️ لم أعثر على زبون يحمل «${query}».`;
      await setConversation(chatId, "idle");
      await send(chatId, `${noResultText}\n\nيمكنك إضافة زبون جديد بالاسم والهاتف فقط.`, { inline_keyboard: [[{ text: "👤 إضافة زبون جديد", callback_data: "customer.create" }], [{ text: "🏠 القائمة", callback_data: "menu" }]] });
      return;
    }
    const purpose = current.state === "maintenance.phone" ? "maintenance" : "customer";
    if (rows.length > 1 && !searchByPhone) {
      await setConversation(chatId, "customer.search.results", { purpose });
      await send(chatId, `🔎 *نتائج البحث عن «${query}»*\n\nاختر الزبون المقصود من القائمة.`, customerSearchResultActions(rows));
      return;
    }
    const customer = rows[0];
    if (purpose === "customer") { await setConversation(chatId, "idle"); await send(chatId, `👤 *${customer.name}*\n📱 ${customer.phoneNormalized}\n\nماذا تريد أن تفعل؟`, await customerActionsWithWhatsApp(customer)); return; }
    await setConversation(chatId, "maintenance.place", { customerId: customer.id, customerName: customer.name });
    await send(chatId, `👤 تم العثور على *${customer.name}*.\n\n📍 اختر مكان تنفيذ الصيانة.`, maintenancePlaceActions());
    return;
  }
  await send(chatId, "⚠️ لم أفهم الإجراء. اضغط /menu لإظهار الخيارات.", true);
}

export async function handleTelegramUpdate(update: TelegramUpdate): Promise<TelegramWebhookOutcome | undefined> {
  const callback = update.callback_query; const message = update.message; const chatId = String(callback?.message?.chat.id ?? message?.chat.id ?? ""); const telegramUserId = String(callback?.from.id ?? message?.from?.id ?? "");
  if (!chatId || !telegramUserId) return;
  if (callback) void answerCallback(callback.id).catch(error => console.warn("[Telegram callback acknowledgement]", { message: error instanceof Error ? error.message : "callback acknowledgement failed", updateId: update.update_id }));
  const user = await linkedUser(chatId);
  if (!user && message?.text && await pairAdminTelegramId(chatId, telegramUserId)) { await send(chatId, "✅ تم ربطك تلقائياً كمسؤول عبر معرّف تيليجرام المعتمد.\n\n🏠 *القائمة الرئيسية*\nاختر الإجراء اليومي الذي تريد تنفيذه.", MENU); return { reply_markup: MENU }; }
  if (callback) { if (user) await menuAction(chatId, user.id, callback.data ?? ""); else await send(chatId, "اربط حسابك أولاً من الإعدادات باستخدام /link."); return; }
  if (message?.contact) { const ok = await pairAdminContact(chatId, telegramUserId, message.contact); if (ok) { await send(chatId, "✅ تم التحقق من جهة الاتصال وربطك كمسؤول.\n\n🏠 *القائمة الرئيسية*\nاختر الإجراء اليومي الذي تريد تنفيذه.", MENU); } else await send(chatId, "⚠️ لا تطابق جهة الاتصال قائمة الأرقام الإدارية، أو لم تُشارك جهتك الشخصية."); return; }
  if (user && message && (message.location || message.photo?.length || message.document)) { try { await handleTelegramMedia(chatId, user.id, message); } catch (error) { await send(chatId, `⚠️ لم يُحفظ المرفق: ${error instanceof Error ? error.message : "خطأ غير متوقع"}`, maintenanceActions()); } return; }
  if (message?.text) {
    const isExplicitMenu = Boolean(user && (message.text.trim() === "/start" || message.text.trim() === "/menu"));
    await handleText(chatId, telegramUserId, user?.id, message.text.trim());
    if (isExplicitMenu) return { reply_markup: MENU };
  }
}

export function verifyTelegramWebhook(secret: string | undefined) { return Boolean(webhookSecret() && secret && secret === webhookSecret()); }
