import { describe, expect, it } from "vitest";
import { inventoryAdjustInputSchema, inventoryCategoryUpdateInputSchema, inventoryProductInputSchema, inventoryProductUpdateInputSchema, invoicePrintSizeInputSchema } from "./operations";

describe("تسعير المخزون المستقل", () => {
  it("يحفظ سعر البيع والتكلفة بالدولار والليرة من دون تحويل تلقائي", () => {
    expect(inventoryProductInputSchema.parse({ name: "ممبرين RO", categoryId: 2, barcode: "MEM-80", status: "active", pricingMethod: "independent", salePriceUsd: 12, salePriceSyp: 180_000, purchaseCostUsd: 7, purchaseCostSyp: 105_000, replacementMonths: 24 })).toMatchObject({ categoryId: 2, barcode: "MEM-80", status: "active", pricingMethod: "independent", salePriceUsd: 12, salePriceSyp: 180_000, purchaseCostUsd: 7, purchaseCostSyp: 105_000 });
  });

  it("يرفض سعراً أو تكلفة سالبة", () => {
    expect(inventoryProductInputSchema.safeParse({ salePriceUsd: -1 }).success).toBe(false);
    expect(inventoryProductInputSchema.safeParse({ purchaseCostSyp: -1 }).success).toBe(false);
  });

  it("يسمح بحركة تلف أو جرد سالبة ويرفض الكمية الصفرية", () => {
    expect(inventoryAdjustInputSchema.parse({ productId: 7, quantityDelta: -2, type: "damage", note: "عبوة تالفة" })).toMatchObject({ productId: 7, quantityDelta: -2, type: "damage" });
    expect(inventoryAdjustInputSchema.safeParse({ productId: 7, quantityDelta: 0, type: "adjustment" }).success).toBe(false);
  });

  it("يقبل تعديل التصنيف والحالة وQR المستقل ومدة التبديل للصنف", () => {
    expect(inventoryProductUpdateInputSchema.parse({ externalId: "prd_123", categoryId: 4, barcode: "BAR-4", qrCode: "QR-4", status: "unavailable", replacementMonths: 12 })).toMatchObject({ categoryId: 4, barcode: "BAR-4", qrCode: "QR-4", status: "unavailable", replacementMonths: 12 });
    expect(inventoryProductUpdateInputSchema.safeParse({ externalId: "prd_123", categoryId: 0 }).success).toBe(false);
    expect(inventoryCategoryUpdateInputSchema.parse({ id: 4, name: "ممبرينات", isActive: false })).toMatchObject({ id: 4, isActive: false });
  });

  it("يقيد مقاس الفاتورة بالمقاسات العربية المدعومة للطباعة", () => {
    expect(invoicePrintSizeInputSchema.parse({ externalId: "inv_123", printSize: "80mm" })).toMatchObject({ printSize: "80mm" });
    expect(invoicePrintSizeInputSchema.safeParse({ externalId: "inv_123", printSize: "Letter" }).success).toBe(false);
  });
});
