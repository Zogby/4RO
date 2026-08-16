import { beforeEach, describe, expect, it, vi } from "vitest";
import { customerLocations, files, maintenanceItems, maintenanceJobs, telegramConversations, telegramLinks } from "../drizzle/schema";

const getDbMock = vi.hoisted(() => vi.fn());
const saveLocationMock = vi.hoisted(() => vi.fn());
const uploadFileMock = vi.hoisted(() => vi.fn());
const signedUrlMock = vi.hoisted(() => vi.fn());
vi.mock("./db", () => ({ getDb: getDbMock }));
vi.mock("./business/core", async () => ({ ...(await vi.importActual<typeof import("./business/core")>("./business/core")), saveTelegramMaintenanceLocation: saveLocationMock }));
vi.mock("./business/files", async () => ({ ...(await vi.importActual<typeof import("./business/files")>("./business/files")), uploadBusinessFile: uploadFileMock }));
vi.mock("./storage", () => ({ storageGetSignedUrl: signedUrlMock }));

import { handleTelegramUpdate, sendInvoiceMaintenanceEvidence } from "./telegram";

let mediaState = "maintenance.media.choose";

function mediaDb() {
  return {
    select: vi.fn(() => ({
      from: vi.fn((table: unknown) => {
        if (table === telegramLinks) return { innerJoin: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([{ id: 7, name: "المالك" }]) })) })) };
        if (table === telegramConversations) return { where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([{ state: mediaState, context: { maintenanceExternalId: "mnt_42" } }]) })) };
        if (table === maintenanceJobs) return { where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([{ id: 42, displayNumber: "MNT-42", laborUsd: "0", laborSyp: "0" }]) })) };
        if (table === maintenanceItems) return { where: vi.fn().mockResolvedValue([]) };
        return { where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([]) })) };
      }),
    })),
    insert: vi.fn(() => ({ values: vi.fn(() => ({ onDuplicateKeyUpdate: vi.fn().mockResolvedValue({}) })) })),
  };
}

function update(message: Record<string, unknown>) { return { update_id: 11, message: { message_id: 1, chat: { id: "chat-7", type: "private" }, from: { id: "42", first_name: "مالك" }, ...message } }; }

function invoiceEvidenceDb() {
  return {
    select: vi.fn(() => ({
      from: vi.fn((table: unknown) => {
        if (table === maintenanceJobs) return { where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([{ id: 42, displayNumber: "MNT-42", locationId: 9 }]) })) };
        if (table === customerLocations) return { where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([{ latitude: "33.5138", longitude: "36.2765", label: "موقع زيارة تيليجرام", addressDescription: "دمشق" }]) })) };
        if (table === files) return { where: vi.fn(() => ({ orderBy: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([{ originalName: "filter.jpg", mimeType: "image/jpeg", storageKey: "private/filter.jpg" }, { originalName: "paper.pdf", mimeType: "application/pdf", storageKey: "private/paper.pdf" }]) })) })) };
        return { where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([]) })) };
      }),
    })),
  };
}

describe("مسار مرفقات تيليجرام لمسودة الصيانة", () => {
  const fetchMock = vi.fn();
  beforeEach(() => { mediaState = "maintenance.media.choose"; process.env.TELEGRAM_BOT_TOKEN = "test-token"; getDbMock.mockResolvedValue(mediaDb()); saveLocationMock.mockReset().mockResolvedValue({ externalId: "loc_1" }); uploadFileMock.mockReset().mockResolvedValue({ externalId: "file_1" }); signedUrlMock.mockReset().mockResolvedValue("https://signed.example/private-file"); fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });

  it("يربط موقع تيليجرام بالمسودة المنزلية المفتوحة", async () => {
    fetchMock.mockResolvedValue({ json: async () => ({ ok: true }) });
    await handleTelegramUpdate(update({ location: { latitude: 33.5138, longitude: 36.2765 } }));
    expect(saveLocationMock).toHaveBeenCalledWith({ maintenanceExternalId: "mnt_42", latitude: 33.5138, longitude: 36.2765, actorUserId: 7 });
    expect(uploadFileMock).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls.some(([, options]) => String((options as RequestInit)?.body).includes('"remove_keyboard":true'))).toBe(true);
  });

  it("ينزّل صورة وPDF من تيليجرام ويحفظهما كمرفقات لصيانة المسودة", async () => {
    fetchMock.mockImplementation(async (url: string) => url.includes("getFile") ? { json: async () => ({ ok: true, result: { file_path: "photos/a.jpg" } }) } : url.includes("/file/bot") ? { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer } : { json: async () => ({ ok: true }) });
    mediaState = "maintenance.media.photo";
    await handleTelegramUpdate(update({ photo: [{ file_id: "photo_1", file_size: 3 }] }));
    expect(uploadFileMock).toHaveBeenCalledWith(expect.objectContaining({ entityType: "maintenance", entityExternalId: "mnt_42", mimeType: "image/jpeg", actorUserId: 7 }));
    uploadFileMock.mockClear();
    mediaState = "maintenance.media.pdf";
    await handleTelegramUpdate(update({ document: { file_id: "pdf_1", file_name: "report.pdf", mime_type: "application/pdf", file_size: 3 } }));
    expect(uploadFileMock).toHaveBeenCalledWith(expect.objectContaining({ entityType: "maintenance", entityExternalId: "mnt_42", originalName: "report.pdf", mimeType: "application/pdf", actorUserId: 7 }));
  });

  it("يرفض المرفق المتأخر بعد العودة إلى لوحة الصيانة ولا يعيد فتح لوحة قديمة", async () => {
    mediaState = "maintenance.panel";
    fetchMock.mockResolvedValue({ json: async () => ({ ok: true }) });
    await handleTelegramUpdate(update({ photo: [{ file_id: "late_photo", file_size: 3 }] }));
    expect(uploadFileMock).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls.some(([, options]) => String((options as RequestInit)?.body).includes("لا توجد خطوة مرفق مفتوحة الآن"))).toBe(true);
  });

  it("يرسل موقع وصورة وPDF المسودة المرتبطة بالفاتورة من التخزين الخاص", async () => {
    getDbMock.mockResolvedValue(invoiceEvidenceDb());
    fetchMock.mockResolvedValue({ json: async () => ({ ok: true }) });
    await sendInvoiceMaintenanceEvidence("chat-7", 42);
    expect(signedUrlMock).toHaveBeenCalledWith("private/filter.jpg");
    expect(signedUrlMock).toHaveBeenCalledWith("private/paper.pdf");
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/sendLocation"))).toBe(true);
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/sendPhoto"))).toBe(true);
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/sendDocument"))).toBe(true);
  });
});
