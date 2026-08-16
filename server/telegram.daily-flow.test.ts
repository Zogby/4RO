import { beforeEach, describe, expect, it, vi } from "vitest";
import { customers, devices, maintenanceItems, maintenanceJobs, telegramConversations, telegramLinks } from "../drizzle/schema";

const getDbMock = vi.hoisted(() => vi.fn());
const createMaintenanceDraftMock = vi.hoisted(() => vi.fn());
const createCustomerMock = vi.hoisted(() => vi.fn());
const createDeviceMock = vi.hoisted(() => vi.fn());
const addMaintenanceItemMock = vi.hoisted(() => vi.fn());
const createAppointmentMock = vi.hoisted(() => vi.fn());
const saveLocationMock = vi.hoisted(() => vi.fn());
const uploadFileMock = vi.hoisted(() => vi.fn());

vi.mock("./db", () => ({ getDb: getDbMock }));
vi.mock("./business/core", async () => ({ ...(await vi.importActual<typeof import("./business/core")>("./business/core")), createCustomer: createCustomerMock, createDevice: createDeviceMock, createMaintenanceDraft: createMaintenanceDraftMock, addMaintenanceItem: addMaintenanceItemMock, saveTelegramMaintenanceLocation: saveLocationMock }));
vi.mock("./business/appointments", async () => ({ ...(await vi.importActual<typeof import("./business/appointments")>("./business/appointments")), createAppointment: createAppointmentMock }));
vi.mock("./business/files", async () => ({ ...(await vi.importActual<typeof import("./business/files")>("./business/files")), uploadBusinessFile: uploadFileMock }));

import { handleTelegramUpdate } from "./telegram";

function update(input: { text?: string; callback?: string; location?: { latitude: number; longitude: number }; photo?: Array<{ file_id: string; file_size?: number }> }) {
  if (input.callback) return { update_id: 1, callback_query: { id: `cb-${input.callback}`, data: input.callback, message: { chat: { id: "chat-daily" }, message_id: 1 }, from: { id: "42" } } };
  return { update_id: 1, message: { message_id: 1, chat: { id: "chat-daily", type: "private" }, from: { id: "42", first_name: "مالك" }, text: input.text, location: input.location, photo: input.photo } };
}

function dailyFlowDb(customerPresent = true, customerMatches?: Array<{ id: number; name: string; phoneNormalized: string; status: string }>, latestDevice?: { id: number; displayName: string }) {
  let currentConversation: { state: string; context: Record<string, unknown> } | undefined;
  const activeCustomer = { id: 33, name: "زبون اختبار", phoneNormalized: "0991234567", status: "active" };
  const matchedCustomers = customerMatches ?? (customerPresent ? [activeCustomer] : []);
  const draft = { id: 88, externalId: "mnt_daily_1", displayNumber: "MNT-2026-000001", laborUsd: "0", laborSyp: "0" };
  return {
    select: vi.fn(() => ({
      from: vi.fn((table: unknown) => {
        if (table === telegramLinks) return { innerJoin: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([{ id: 7, name: "المالك" }]) })) })) };
        if (table === telegramConversations) return { where: vi.fn(() => ({ limit: vi.fn().mockImplementation(async () => currentConversation ? [currentConversation] : []) })) };
        if (table === customers) return { where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue(matchedCustomers) })) };
        if (table === devices) return { where: vi.fn(() => ({ orderBy: vi.fn(() => ({ limit: vi.fn().mockResolvedValue(latestDevice ? [latestDevice] : []) })) })) };
        if (table === maintenanceJobs) return { where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([draft]) })) };
        if (table === maintenanceItems) return { where: vi.fn().mockResolvedValue([]) };
        return { where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([]) })) };
      }),
    })),
    insert: vi.fn((table: unknown) => ({ values: vi.fn((value: { state?: string; context?: Record<string, unknown> }) => ({ onDuplicateKeyUpdate: vi.fn(async () => { if (table === telegramConversations) currentConversation = { state: value.state ?? "idle", context: value.context ?? {} }; }) })) })),
  };
}

describe("المسار اليومي للبوت: بحث ثم مسودة ثم مرفقات", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    process.env.TELEGRAM_BOT_TOKEN = "test-token";
    getDbMock.mockResolvedValue(dailyFlowDb());
    createMaintenanceDraftMock.mockReset().mockResolvedValue({ externalId: "mnt_daily_1", displayNumber: "MNT-2026-000001" });
    createCustomerMock.mockReset().mockResolvedValue({ duplicate: null, customer: { id: 44, name: "زبون جديد", phoneNormalized: "0991555555" } });
    createDeviceMock.mockReset().mockResolvedValue({ id: 97, qrCode: "RO-DAILY-1" });
    addMaintenanceItemMock.mockReset().mockResolvedValue(undefined);
    createAppointmentMock.mockReset().mockResolvedValue({ externalId: "apt_daily_1" });
    saveLocationMock.mockReset().mockResolvedValue({ externalId: "loc_daily_1" });
    uploadFileMock.mockReset().mockResolvedValue({ externalId: "file_daily_1" });
    fetchMock.mockReset().mockImplementation(async (url: string) => url.includes("getFile") ? { json: async () => ({ ok: true, result: { file_path: "photos/daily.jpg" } }) } : url.includes("/file/bot") ? { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer } : { json: async () => ({ ok: true }) });
    vi.stubGlobal("fetch", fetchMock);
  });

  it("يحافظ على ربط الزبون والمسودة والموقع والصورة عبر الخطوات المتتالية", async () => {
    await handleTelegramUpdate(update({ callback: "customer.search" }));
    await handleTelegramUpdate(update({ text: "0991234567" }));
    await handleTelegramUpdate(update({ callback: "maintenance.customer.33" }));
    await handleTelegramUpdate(update({ callback: "maintenance.place.home" }));
    expect(createMaintenanceDraftMock).toHaveBeenCalledWith(expect.objectContaining({ customerId: 33, createdByUserId: 7, servicePlace: "home" }));

    await handleTelegramUpdate(update({ callback: "maintenance.media" }));
    await handleTelegramUpdate(update({ location: { latitude: 33.5138, longitude: 36.2765 } }));
    await handleTelegramUpdate(update({ callback: "maintenance.media" }));
    await handleTelegramUpdate(update({ text: "📷 صورة الفلتر" }));
    await handleTelegramUpdate(update({ photo: [{ file_id: "daily_photo", file_size: 3 }] }));

    expect(saveLocationMock).toHaveBeenCalledWith({ maintenanceExternalId: "mnt_daily_1", latitude: 33.5138, longitude: 36.2765, actorUserId: 7 });
    expect(uploadFileMock).toHaveBeenCalledWith(expect.objectContaining({ entityType: "maintenance", entityExternalId: "mnt_daily_1", mimeType: "image/jpeg", actorUserId: 7 }));
  });

  it("يوحد الزبون غير الموجود بعد الحفظ مع خيارات بيع RO أو صيانة أو حفظ فقط", async () => {
    getDbMock.mockResolvedValue(dailyFlowDb(false));
    await handleTelegramUpdate(update({ callback: "maintenance.create" }));
    await handleTelegramUpdate(update({ text: "0991555555" }));
    await handleTelegramUpdate(update({ text: "زبون جديد" }));
    expect(createCustomerMock).toHaveBeenCalledWith(expect.objectContaining({ name: "زبون جديد", phone: "0991555555", createdByUserId: 7 }));
    const messages = fetchMock.mock.calls.filter(([url]) => String(url).includes("sendMessage")).map(([, options]) => JSON.parse(String((options as { body: string }).body)) as { text: string; reply_markup?: { inline_keyboard?: Array<Array<{ text: string }>> } });
    const finalMessage = messages.at(-1);
    expect(finalMessage?.text).toContain("ماذا تريد أن تفعل الآن؟");
    expect(finalMessage?.reply_markup?.inline_keyboard?.flat().map(item => item.text)).toEqual(expect.arrayContaining(["🆕 بيع / تركيب فلتر RO", "🔧 صيانة فلتر", "✅ حفظ كزبون فقط"]));
  });

  it("يبحث بجزء من الاسم ويعرض النتائج المتعددة للاختيار قبل بدء أي إجراء", async () => {
    getDbMock.mockResolvedValue(dailyFlowDb(true, [
      { id: 33, name: "محمد زغبي", phoneNormalized: "0991234567", status: "active" },
      { id: 34, name: "محمد علي", phoneNormalized: "0991888888", status: "active" },
    ]));
    await handleTelegramUpdate(update({ callback: "customer.search" }));
    await handleTelegramUpdate(update({ text: "محمد" }));
    const messages = fetchMock.mock.calls.filter(([url]) => String(url).includes("sendMessage")).map(([, options]) => JSON.parse(String((options as { body: string }).body)) as { text: string; reply_markup?: { inline_keyboard?: Array<Array<{ text: string; callback_data?: string }>> } });
    const finalMessage = messages.at(-1);
    expect(finalMessage?.text).toContain("نتائج البحث عن «محمد»");
    expect(finalMessage?.reply_markup?.inline_keyboard?.flat().map(item => item.callback_data)).toEqual(expect.arrayContaining(["customer.select.33", "customer.select.34"]));
  });

  it("ينشئ بيع وتركيب RO بسعر وأجور اختيارية وبند فاتورة من دون إرفاق القائمة الرئيسية", async () => {
    await handleTelegramUpdate(update({ callback: "customer.sell.33" }));
    await handleTelegramUpdate(update({ text: "فلتر مطبخ | Aqua | 7 مراحل | 75 | RO-NEW-1" }));
    await handleTelegramUpdate(update({ text: "مضخة 24 فولت وخزان 3.2 غالون" }));
    await handleTelegramUpdate(update({ text: "85 | 1250000" }));
    await handleTelegramUpdate(update({ callback: "sale.ro.stock.manual" }));
    await handleTelegramUpdate(update({ text: "10 | 150000" }));
    await handleTelegramUpdate(update({ callback: "sale.ro.followup.0" }));

    expect(createDeviceMock).toHaveBeenCalledWith(expect.objectContaining({ customerId: 33, kind: "home", notesInternal: "مضخة 24 فولت وخزان 3.2 غالون" }));
    expect(createMaintenanceDraftMock).toHaveBeenCalledWith(expect.objectContaining({ customerId: 33, deviceId: 97, servicePlace: "home", laborUsd: 10, laborSyp: 150000 }));
    expect(addMaintenanceItemMock).toHaveBeenCalledWith(expect.objectContaining({ maintenanceExternalId: "mnt_daily_1", description: "فلتر مطبخ", unitPriceUsd: 85, unitPriceSyp: 1250000 }));
    const messages = fetchMock.mock.calls.filter(([url]) => String(url).includes("sendMessage")).map(([, options]) => JSON.parse(String((options as { body: string }).body)) as { reply_markup?: { inline_keyboard?: Array<Array<{ text: string }>> } });
    expect(messages.some(message => message.reply_markup?.inline_keyboard?.flat().some(item => item.text === "📊 ملخص اليوم"))).toBe(false);
  });

  it("ينتقل من أزرار سعر USD وSYP إلى فترة متابعة شهر وينشئ الموعد بعد تأكيد callback المبكر", async () => {
    await handleTelegramUpdate(update({ callback: "customer.sell.33" }));
    await handleTelegramUpdate(update({ text: "فلتر مطبخ | Aqua | 7 مراحل | 75 | RO-NEW-2" }));
    await handleTelegramUpdate(update({ text: "⏭ تخطي الوصف الفني" }));
    await handleTelegramUpdate(update({ callback: "sale.ro.price.USD" }));
    await handleTelegramUpdate(update({ text: "85" }));
    await handleTelegramUpdate(update({ callback: "sale.ro.price.SYP" }));
    await handleTelegramUpdate(update({ text: "1250000" }));
    await handleTelegramUpdate(update({ callback: "sale.ro.price.done" }));
    await handleTelegramUpdate(update({ callback: "sale.ro.stock.manual" }));
    await handleTelegramUpdate(update({ callback: "sale.ro.installation.USD" }));
    await handleTelegramUpdate(update({ text: "10" }));
    await handleTelegramUpdate(update({ callback: "sale.ro.installation.SYP" }));
    await handleTelegramUpdate(update({ text: "150000" }));
    await handleTelegramUpdate(update({ callback: "sale.ro.installation.done" }));
    await handleTelegramUpdate(update({ callback: "sale.ro.followup.1" }));

    expect(createAppointmentMock).toHaveBeenCalledWith(expect.objectContaining({ customerId: 33, deviceId: 97, serviceType: "متابعة فلتر RO بعد البيع" }));
    expect(createMaintenanceDraftMock).toHaveBeenCalledWith(expect.objectContaining({ laborUsd: 10, laborSyp: 150000 }));
    const callbackAck = fetchMock.mock.invocationCallOrder.find((_, index) => String(fetchMock.mock.calls[index]?.[0]).includes("answerCallbackQuery"));
    expect(callbackAck).toBeLessThan(createDeviceMock.mock.invocationCallOrder[0]!);
  });

  it("يربط الصيانة اللاحقة تلقائياً بآخر جهاز RO نشط للزبون", async () => {
    getDbMock.mockResolvedValue(dailyFlowDb(true, undefined, { id: 97, displayName: "فلتر RO جديد" }));
    await handleTelegramUpdate(update({ callback: "maintenance.customer.33" }));
    await handleTelegramUpdate(update({ callback: "maintenance.place.home" }));
    expect(createMaintenanceDraftMock).toHaveBeenCalledWith(expect.objectContaining({ customerId: 33, deviceId: 97, servicePlace: "home" }));
  });

  it("يعرض قائمة الإدارة كاملة عند /start و/menu من دون رسالة إغلاق لوحة", async () => {
    await handleTelegramUpdate(update({ text: "/start" }));
    await handleTelegramUpdate(update({ text: "/menu" }));
    const messages = fetchMock.mock.calls.filter(([url]) => String(url).includes("sendMessage")).map(([, options]) => JSON.parse(String((options as { body: string }).body)) as { text: string; reply_markup?: { inline_keyboard?: Array<Array<{ text: string }>> } });
    const startMenu = messages.at(-2); const menuMenu = messages.at(-1);
    for (const message of [startMenu, menuMenu]) {
      expect(message?.text).toContain("أهلاً بك في إدارة فلاتر RO");
      expect(message?.text).not.toContain("تم إغلاق لوحة");
      expect(message?.reply_markup?.inline_keyboard?.flat().map(item => item.text)).toEqual(expect.arrayContaining(["📊 ملخص اليوم", "👤 زبون جديد", "🔎 بحث عن زبون"]));
    }
  });
});
