import "fake-indexeddb/auto";
import { webcrypto } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { enqueueOfflineOperation, listOfflineOperations, removeOfflineOperation } from "./offlineQueue";

if (!globalThis.crypto?.subtle) Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
if (!globalThis.btoa) Object.defineProperty(globalThis, "btoa", { value: (value: string) => Buffer.from(value, "binary").toString("base64"), configurable: true });
if (!globalThis.atob) Object.defineProperty(globalThis, "atob", { value: (value: string) => Buffer.from(value, "base64").toString("binary"), configurable: true });

function deleteQueueDatabase() {
  return new Promise<void>((resolve, reject) => { const request = indexedDB.deleteDatabase("ro-filter-offline"); request.onsuccess = () => resolve(); request.onerror = () => reject(request.error); });
}

function rawOperation() {
  return new Promise<Record<string, unknown>>((resolve, reject) => {
    const request = indexedDB.open("ro-filter-offline");
    request.onsuccess = () => { const db = request.result; const get = db.transaction("operations", "readonly").objectStore("operations").getAll(); get.onsuccess = () => { resolve(get.result[0] as Record<string, unknown>); db.close(); }; get.onerror = () => reject(get.error); };
    request.onerror = () => reject(request.error);
  });
}

describe("طابور العمل دون اتصال", () => {
  beforeEach(async () => { await deleteQueueDatabase(); });
  it("يشفّر بيانات الزبون في IndexedDB ثم يفكها للمزامنة", async () => {
    const operation = await enqueueOfflineOperation("customer.create", { name: "عميل اختبار مشفّر", phone: "+963933123456" });
    const stored = await rawOperation();
    expect(stored.payload).toBeUndefined(); expect(String(stored.encryptedPayload)).not.toContain("عميل اختبار مشفّر"); expect(stored.iv).toBeTruthy();
    await expect(listOfflineOperations()).resolves.toEqual([expect.objectContaining({ id: operation.id, payload: { name: "عميل اختبار مشفّر", phone: "+963933123456" } })]);
    await removeOfflineOperation(operation.id); await expect(listOfflineOperations()).resolves.toEqual([]);
  });
});
