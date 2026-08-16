import { beforeEach, describe, expect, it, vi } from "vitest";
import { appSettings, auditLogs, customers, telegramLinks, users } from "../../drizzle/schema";

const getDbMock = vi.hoisted(() => vi.fn());
const createCustomerMock = vi.hoisted(() => vi.fn());
const createDeviceMock = vi.hoisted(() => vi.fn());
const writeAuditMock = vi.hoisted(() => vi.fn());

vi.mock("../db", () => ({ getDb: getDbMock }));
vi.mock("./core", () => ({ createCustomer: createCustomerMock, createDevice: createDeviceMock, writeAudit: writeAuditMock }));

import { resetBusinessData, seedDemoCustomers } from "./adminTools";

function emptyDb() {
  return {
    select: vi.fn(() => ({ from: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([]) })) })),
    transaction: vi.fn(async (callback: (tx: { delete: ReturnType<typeof vi.fn> }) => Promise<void>) => {
      const deleted: unknown[] = [];
      const tx = { delete: vi.fn((table: unknown) => { deleted.push(table); return { where: vi.fn().mockResolvedValue(undefined) }; }) };
      await callback(tx);
      return deleted;
    }),
  };
}

describe("أدوات الإدارة الحساسة", () => {
  beforeEach(() => {
    createCustomerMock.mockReset(); createDeviceMock.mockReset(); writeAuditMock.mockReset().mockResolvedValue(undefined);
  });

  it("يرفض إدخال بيانات تجريبية عندما تكون قاعدة الزبائن غير فارغة", async () => {
    getDbMock.mockResolvedValue({ select: vi.fn(() => ({ from: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([{ id: 1 }]) })) })) });
    await expect(seedDemoCustomers(7)).rejects.toThrow("قاعدة الزبائن ليست فارغة");
    expect(createCustomerMock).not.toHaveBeenCalled();
    expect(createDeviceMock).not.toHaveBeenCalled();
  });

  it("ينشئ بيانات تجريبية فقط في قاعدة فارغة ويسجل تدقيقاً واضحاً", async () => {
    getDbMock.mockResolvedValue(emptyDb());
    createCustomerMock.mockImplementation(async ({ name }: { name: string }) => ({ customer: { id: Number(name.slice(-2)) } }));
    createDeviceMock.mockImplementation(async ({ customerId }: { customerId: number }) => ({ id: customerId + 100 }));
    await expect(seedDemoCustomers(7)).resolves.toEqual({ customers: 10, devices: 10 });
    expect(createCustomerMock).toHaveBeenCalledTimes(10);
    expect(createDeviceMock).toHaveBeenCalledTimes(10);
    expect(writeAuditMock).toHaveBeenCalledWith(expect.objectContaining({ actorUserId: 7, action: "demo.seed.create", afterData: { customers: 10, devices: 10 } }));
  });

  it("لا يضع التصفير المستخدمين أو الإعدادات أو روابط المالك أو سجل التدقيق في قائمة الحذف", async () => {
    const db = emptyDb(); getDbMock.mockResolvedValue(db);
    await expect(resetBusinessData(7)).resolves.toEqual({ ok: true });
    const transactionCallback = db.transaction.mock.calls[0]?.[0] as (tx: { delete: ReturnType<typeof vi.fn> }) => Promise<void>;
    const tx = { delete: vi.fn((table: unknown) => ({ where: vi.fn().mockResolvedValue(undefined) })) };
    await transactionCallback(tx);
    const directlyDeleted = tx.delete.mock.calls.map(([table]) => table);
    expect(directlyDeleted).not.toEqual(expect.arrayContaining([users, appSettings, auditLogs]));
    expect(tx.delete).toHaveBeenCalledWith(telegramLinks);
    expect(writeAuditMock).toHaveBeenCalledWith(expect.objectContaining({ actorUserId: 7, action: "business.reset.confirmed" }));
  });
});
