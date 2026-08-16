import { beforeEach, describe, expect, it, vi } from "vitest";
import { auditLogs, customers, invoices, maintenanceJobs, telegramLinks } from "../drizzle/schema";

const getDbMock = vi.hoisted(() => vi.fn());
vi.mock("./db", () => ({ getDb: getDbMock }));

import { handleTelegramUpdate } from "./telegram";

type DbOptions = { approvedPhones?: string[]; owner?: boolean };

function fakeDb(options: DbOptions = {}) {
  const noJoinResults: Array<unknown[]> = [];
  if (options.approvedPhones) noJoinResults.push([{ value: options.approvedPhones }]);
  if (options.owner === true) noJoinResults.push([{ id: 1 }]);
  let noJoinIndex = 0;
  const insertedTables: unknown[] = [];
  const insert = vi.fn((table: unknown) => { insertedTables.push(table); return { values: vi.fn(() => ({ onDuplicateKeyUpdate: vi.fn().mockResolvedValue(undefined) })) }; });
  return {
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        innerJoin: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([{ id: 2, name: "موظف" }]) })) })),
        where: vi.fn(() => ({ limit: vi.fn().mockImplementation(async () => noJoinResults[noJoinIndex++] ?? []) })),
      })),
    })),
    insert,
    insertedTables,
  };
}

function textUpdate(text: string) {
  return { update_id: 1, message: { message_id: 1, text, chat: { id: "chat-1", type: "private" }, from: { id: "42", first_name: "موظف" } } };
}

function contactUpdate(phone: string, userId = "42") {
  return { update_id: 2, message: { message_id: 1, contact: { phone_number: phone, user_id: userId }, chat: { id: "chat-1", type: "private" }, from: { id: "42", first_name: "موظف" } } };
}

describe("تدفق حماية مسؤول بوت تيليجرام", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    process.env.TELEGRAM_BOT_TOKEN = "test-token";
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ json: async () => ({ ok: true }) });
    vi.stubGlobal("fetch", fetchMock);
  });

  it("يرفض أوامر قائمة المسؤولين لغير المالك ولا يكتب في قاعدة البيانات", async () => {
    const db = fakeDb({ owner: false });
    getDbMock.mockResolvedValue(db);
    await handleTelegramUpdate(textUpdate("/admins"));
    await handleTelegramUpdate(textUpdate("/admin_add 0991197397"));
    await handleTelegramUpdate(textUpdate("/admin_remove 0991197397"));
    expect(db.insert).not.toHaveBeenCalled();
    const messages = fetchMock.mock.calls.map(([, body]) => JSON.parse(String((body as RequestInit).body)).text);
    expect(messages).toContain("🔒 فقط المسؤول المربوط يستطيع عرض أرقام المسؤولين.");
    expect(messages).toContain("🔒 لا تملك صلاحية تعديل قائمة المسؤولين.");
  });

  it("يرفض جهة اتصال غير معتمدة ضمن تحديث البوت الفعلي", async () => {
    const db = fakeDb({ approvedPhones: ["0991197397"] });
    getDbMock.mockResolvedValue(db);
    await handleTelegramUpdate(contactUpdate("0990000000"));
    expect(db.insert).not.toHaveBeenCalled();
    const payload = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body));
    expect(payload.text).toContain("لا تطابق جهة الاتصال قائمة الأرقام الإدارية");
  });

  it("يربط جهة اتصال المالك المعتمدة من دون إنشاء بيانات تشغيلية أو إرسال رسالة لزبون", async () => {
    const db = fakeDb({ approvedPhones: ["0991197397"], owner: true });
    getDbMock.mockResolvedValue(db);
    await handleTelegramUpdate(contactUpdate("+963991197397"));
    expect(db.insert).toHaveBeenCalledTimes(2);
    expect(db.insertedTables).toEqual([telegramLinks, auditLogs]);
    expect(db.insertedTables).not.toContain(customers);
    expect(db.insertedTables).not.toContain(invoices);
    expect(db.insertedTables).not.toContain(maintenanceJobs);
    const payload = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body));
    expect(payload.text).toContain("تم التحقق من جهة الاتصال وربطك كمسؤول");
    expect(fetchMock.mock.calls.every(([, body]) => JSON.parse(String((body as RequestInit).body)).chat_id === "chat-1")).toBe(true);
  });
});
