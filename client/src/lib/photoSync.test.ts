import { describe, expect, it, vi } from "vitest";
import { submitPhotoByConnectivity } from "./photoSync";

describe("رفع صور الصيانة حسب الاتصال", () => {
  it("يضع الصورة في الطابور عند الانقطاع ولا يستدعي الرفع المباشر", async () => {
    const queue = vi.fn().mockResolvedValue(undefined); const upload = vi.fn();
    await expect(submitPhotoByConnectivity(false, { entityType: "maintenance", entityExternalId: "mnt_1", base64: "data" }, queue, upload)).resolves.toBe("queued");
    expect(queue).toHaveBeenCalledOnce(); expect(upload).not.toHaveBeenCalled();
  });

  it("يرفع الصورة مباشرة عند توفر الشبكة", async () => {
    const queue = vi.fn().mockResolvedValue(undefined); const upload = vi.fn();
    await expect(submitPhotoByConnectivity(true, { entityType: "maintenance", entityExternalId: "mnt_1", base64: "data" }, queue, upload)).resolves.toBe("uploaded");
    expect(upload).toHaveBeenCalledOnce(); expect(queue).not.toHaveBeenCalled();
  });
});
