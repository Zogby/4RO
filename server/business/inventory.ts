import { desc, eq, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { appSettings, auditLogs, inventoryMovements, inventoryUnits, productCategories, products, purchaseOrderItems, purchaseOrders, suppliers } from "../../drizzle/schema";
import { getDb } from "../db";
import { newExternalId, writeAudit } from "./core";
import { roundSypAmount } from "./currency";

export async function listInventoryProducts() {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  return db.select({
    product: products,
    categoryName: productCategories.name,
    quantity: sql<string>`coalesce(sum(${inventoryMovements.quantityDelta}), 0)`,
  }).from(products).leftJoin(inventoryMovements, eq(inventoryMovements.productId, products.id)).leftJoin(productCategories, eq(products.categoryId, productCategories.id)).groupBy(products.id, productCategories.id).orderBy(desc(products.createdAt));
}

export async function listProductCategories() {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  return db.select().from(productCategories).orderBy(productCategories.name);
}

export async function createProductCategory(input: { name: string; parentId?: number; actorUserId: number }) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const name = input.name.trim(); if (!name) throw new Error("اسم التصنيف مطلوب");
  if (input.parentId) {
    const parent = (await db.select({ id: productCategories.id }).from(productCategories).where(eq(productCategories.id, input.parentId)).limit(1))[0];
    if (!parent) throw new Error("التصنيف الأب غير موجود");
  }
  await db.insert(productCategories).values({ name, parentId: input.parentId });
  const category = (await db.select().from(productCategories).where(eq(productCategories.name, name)).orderBy(desc(productCategories.id)).limit(1))[0];
  if (!category) throw new Error("تعذر حفظ التصنيف");
  await writeAudit({ actorUserId: input.actorUserId, action: "inventory.category.create", entityType: "product_category", entityExternalId: String(category.id), afterData: { name, parentId: input.parentId ?? null } });
  return category;
}

export function productQrCode(qrCode?: string | null, barcode?: string | null, generatedCode?: string | null): string {
  return qrCode?.trim() || barcode?.trim() || generatedCode || `PRD-${nanoid(10).toUpperCase()}`;
}

export function purchaseReceiptTotals(input: { unitCostUsd: number; unitCostSyp: number; quantity: number; roundingSyp: number }) {
  if (![input.unitCostUsd, input.unitCostSyp, input.quantity].every(Number.isFinite) || input.quantity <= 0) throw new Error("تكلفة وكمية الاستلام يجب أن تكون صالحة");
  return { totalUsd: input.unitCostUsd * input.quantity, totalSyp: roundSypAmount(input.unitCostSyp * input.quantity, input.roundingSyp) };
}

export async function updateProductCategory(input: { id: number; name?: string; parentId?: number | null; isActive?: boolean; actorUserId: number }) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const category = (await db.select().from(productCategories).where(eq(productCategories.id, input.id)).limit(1))[0];
  if (!category) throw new Error("التصنيف غير موجود");
  if (input.parentId === input.id) throw new Error("لا يمكن جعل التصنيف أباً لنفسه");
  if (input.parentId) {
    const parent = (await db.select({ id: productCategories.id }).from(productCategories).where(eq(productCategories.id, input.parentId)).limit(1))[0];
    if (!parent) throw new Error("التصنيف الأب غير موجود");
  }
  const changes = { ...(input.name !== undefined ? { name: input.name.trim() } : {}), ...(input.parentId !== undefined ? { parentId: input.parentId } : {}), ...(input.isActive !== undefined ? { isActive: input.isActive } : {}) };
  if (changes.name === "") throw new Error("اسم التصنيف مطلوب");
  await db.update(productCategories).set(changes).where(eq(productCategories.id, category.id));
  await writeAudit({ actorUserId: input.actorUserId, action: "inventory.category.update", entityType: "product_category", entityExternalId: String(category.id), beforeData: { name: category.name, parentId: category.parentId, isActive: category.isActive }, afterData: changes });
  return { ...category, ...changes };
}

export async function createProduct(input: { name?: string; unit?: string; categoryId?: number; barcode?: string; qrCode?: string; status?: "active" | "inactive" | "unavailable" | "needs_review"; reorderLevel?: number; pricingMethod?: "usd_only" | "syp_only" | "independent" | "automatic"; salePriceUsd?: number; salePriceSyp?: number; purchaseCostUsd?: number; purchaseCostSyp?: number; replacementMonths?: number; actorUserId: number }) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const isNamed = Boolean(input.name?.trim());
  const externalId = newExternalId("prd");
  const name = input.name?.trim() || `صنف غير مسمى ${nanoid(4).toUpperCase()}`;
  if (input.categoryId) {
    const category = (await db.select({ id: productCategories.id }).from(productCategories).where(eq(productCategories.id, input.categoryId)).limit(1))[0];
    if (!category) throw new Error("التصنيف المختار غير موجود");
  }
  const barcode = input.barcode?.trim() || undefined;
  const qrCode = productQrCode(input.qrCode, barcode);
  await db.insert(products).values({
    externalId, name, categoryId: input.categoryId, barcode, qrCode, unit: input.unit?.trim() || "قطعة", reorderLevel: String(input.reorderLevel ?? 0),
    pricingMethod: input.pricingMethod ?? "usd_only", salePriceUsd: String(input.salePriceUsd ?? 0), salePriceSyp: String(input.salePriceSyp ?? 0),
    purchaseCostUsd: String(input.purchaseCostUsd ?? 0), purchaseCostSyp: String(input.purchaseCostSyp ?? 0), replacementMonths: input.replacementMonths,
    status: isNamed ? input.status ?? "active" : "needs_review", createdByUserId: input.actorUserId,
  });
  const product = (await db.select().from(products).where(eq(products.externalId, externalId)).limit(1))[0];
  if (!product) throw new Error("تعذر حفظ الصنف");
  await writeAudit({ actorUserId: input.actorUserId, action: "inventory.product.create", entityType: "product", entityExternalId: externalId, afterData: { name, categoryId: input.categoryId ?? null, barcode: barcode ?? null, qrCode, status: product.status } });
  return product;
}

export async function updateProduct(input: { externalId: string; name?: string; unit?: string; categoryId?: number | null; barcode?: string | null; qrCode?: string | null; status?: "active" | "inactive" | "unavailable" | "needs_review"; reorderLevel?: number; pricingMethod?: "usd_only" | "syp_only" | "independent" | "automatic"; salePriceUsd?: number; salePriceSyp?: number; purchaseCostUsd?: number; purchaseCostSyp?: number; replacementMonths?: number | null; actorUserId: number }) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const product = (await db.select().from(products).where(eq(products.externalId, input.externalId)).limit(1))[0];
  if (!product) throw new Error("الصنف غير موجود");
  if (input.categoryId) {
    const category = (await db.select({ id: productCategories.id }).from(productCategories).where(eq(productCategories.id, input.categoryId)).limit(1))[0];
    if (!category) throw new Error("التصنيف المختار غير موجود");
  }
  const barcode = input.barcode === undefined ? product.barcode : input.barcode?.trim() || null;
  const qrCode = input.qrCode === undefined ? product.qrCode : productQrCode(input.qrCode, barcode, product.qrCode);
  const changes = { ...(input.name !== undefined ? { name: input.name.trim() } : {}), ...(input.unit !== undefined ? { unit: input.unit.trim() || "قطعة" } : {}), ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}), ...(input.barcode !== undefined ? { barcode } : {}), ...(input.qrCode !== undefined || input.barcode !== undefined ? { qrCode } : {}), ...(input.status !== undefined ? { status: input.status } : {}), ...(input.reorderLevel !== undefined ? { reorderLevel: String(input.reorderLevel) } : {}), ...(input.pricingMethod !== undefined ? { pricingMethod: input.pricingMethod } : {}), ...(input.salePriceUsd !== undefined ? { salePriceUsd: String(input.salePriceUsd) } : {}), ...(input.salePriceSyp !== undefined ? { salePriceSyp: String(input.salePriceSyp) } : {}), ...(input.purchaseCostUsd !== undefined ? { purchaseCostUsd: String(input.purchaseCostUsd) } : {}), ...(input.purchaseCostSyp !== undefined ? { purchaseCostSyp: String(input.purchaseCostSyp) } : {}), ...(input.replacementMonths !== undefined ? { replacementMonths: input.replacementMonths } : {}), updatedAt: new Date() };
  if (changes.name === "") throw new Error("اسم الصنف مطلوب");
  await db.update(products).set(changes).where(eq(products.id, product.id));
  await writeAudit({ actorUserId: input.actorUserId, action: "inventory.product.update", entityType: "product", entityExternalId: product.externalId, beforeData: { name: product.name, categoryId: product.categoryId, barcode: product.barcode, qrCode: product.qrCode, status: product.status, replacementMonths: product.replacementMonths }, afterData: changes });
  return { ...product, ...changes };
}

export async function adjustInventory(input: { productId: number; quantityDelta: number; type: "purchase" | "damage" | "adjustment" | "customer_return" | "supplier_return" | "sample"; note?: string; actorUserId: number }) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  return db.transaction(async tx => {
    const product = (await tx.select().from(products).where(eq(products.id, input.productId)).limit(1))[0];
    if (!product) throw new Error("الصنف غير موجود");
    const balanceRow = await tx.select({ quantity: sql<string>`coalesce(sum(${inventoryMovements.quantityDelta}), 0)` }).from(inventoryMovements).where(eq(inventoryMovements.productId, input.productId));
    const balance = Number(balanceRow[0]?.quantity ?? 0);
    if (!product.allowNegativeStock && balance + input.quantityDelta < 0) throw new Error("لا يمكن أن يصبح رصيد المخزون سالباً");
    const externalId = newExternalId("mov");
    await tx.insert(inventoryMovements).values({
      externalId, productId: input.productId, movementType: input.type, quantityDelta: String(input.quantityDelta),
      unitCostUsd: product.purchaseCostUsd, unitCostSyp: product.purchaseCostSyp, note: input.note, createdByUserId: input.actorUserId,
    });
    await tx.insert(auditLogs).values({ actorUserId: input.actorUserId, action: "inventory.adjust", entityType: "product", entityExternalId: product.externalId, afterData: { quantityDelta: input.quantityDelta, type: input.type } });
    return { product, balanceAfter: balance + input.quantityDelta };
  });
}

export async function createSupplier(input: { name?: string; phone?: string; actorUserId: number }) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const externalId = newExternalId("sup");
  const name = input.name?.trim() || `مورد غير مسمى ${nanoid(4).toUpperCase()}`;
  await db.insert(suppliers).values({ externalId, name, phone: input.phone?.trim() });
  await writeAudit({ actorUserId: input.actorUserId, action: "supplier.create", entityType: "supplier", entityExternalId: externalId, afterData: { name } });
  return (await db.select().from(suppliers).where(eq(suppliers.externalId, externalId)).limit(1))[0];
}

export async function listSuppliers() {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  return db.select({ id: suppliers.id, name: suppliers.name, phone: suppliers.phone, status: suppliers.status }).from(suppliers).orderBy(desc(suppliers.createdAt));
}

export async function receiveSimplePurchase(input: { productId: number; quantity: number; unitCostUsd?: number; unitCostSyp?: number; supplierId?: number; serialNumbers?: string[]; actorUserId: number }) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  return db.transaction(async tx => {
    const product = (await tx.select().from(products).where(eq(products.id, input.productId)).limit(1))[0];
    if (!product) throw new Error("الصنف غير موجود");
    const externalId = newExternalId("pur");
    const displayNumber = `PUR-${new Date().getUTCFullYear()}-${externalId.slice(-6).toUpperCase()}`;
    const usd = input.unitCostUsd ?? Number(product.purchaseCostUsd); const syp = input.unitCostSyp ?? Number(product.purchaseCostSyp);
    const currencySetting = (await tx.select().from(appSettings).where(eq(appSettings.key, "business.currency")).limit(1))[0];
    const currencyValue = (currencySetting?.value && typeof currencySetting.value === "object" ? currencySetting.value : {}) as { exchangeRate?: number; roundingSyp?: number };
    const exchangeRate = Number(currencyValue.exchangeRate ?? 1);
    const roundingSyp = Math.max(0, Math.floor(Number(currencyValue.roundingSyp ?? 0)));
    const totals = purchaseReceiptTotals({ unitCostUsd: usd, unitCostSyp: syp, quantity: input.quantity, roundingSyp });
    const serialNumbers = Array.from(new Set((input.serialNumbers ?? []).map(value => value.trim()).filter(Boolean)));
    if (serialNumbers.length && (!Number.isInteger(input.quantity) || serialNumbers.length !== input.quantity)) throw new Error("عند إدخال أرقام تسلسلية يجب أن يساوي عددها كمية الاستلام الصحيحة.");
    await tx.insert(purchaseOrders).values({ externalId, displayNumber, supplierId: input.supplierId, status: "received", exchangeRateSnapshot: String(exchangeRate), roundingSypSnapshot: roundingSyp, totalUsd: String(totals.totalUsd), totalSyp: String(totals.totalSyp), receivedAt: new Date(), createdByUserId: input.actorUserId });
    const purchase = (await tx.select().from(purchaseOrders).where(eq(purchaseOrders.externalId, externalId)).limit(1))[0];
    if (!purchase) throw new Error("تعذر حفظ أمر الشراء");
    await tx.insert(purchaseOrderItems).values({ purchaseOrderId: purchase.id, productId: product.id, quantityOrdered: String(input.quantity), quantityReceived: String(input.quantity), unitCostUsd: String(usd), unitCostSyp: String(syp) });
    await tx.insert(inventoryMovements).values({ externalId: newExternalId("mov"), productId: product.id, movementType: "purchase", quantityDelta: String(input.quantity), unitCostUsd: String(usd), unitCostSyp: String(syp), referenceType: "purchase_order", referenceExternalId: externalId, createdByUserId: input.actorUserId });
    if (serialNumbers.length) await tx.insert(inventoryUnits).values(serialNumbers.map(serialNumber => ({ externalId: newExternalId("unit"), productId: product.id, serialNumber, status: "available" as const, createdByUserId: input.actorUserId })));
    await tx.insert(auditLogs).values({ actorUserId: input.actorUserId, action: "purchase.receive", entityType: "purchase_order", entityExternalId: externalId, afterData: { productId: product.id, quantity: input.quantity, serialUnits: serialNumbers.length, exchangeRate, roundingSyp, totalUsd: totals.totalUsd, totalSyp: totals.totalSyp } });
    return { externalId, displayNumber, serialUnits: serialNumbers.length };
  });
}
