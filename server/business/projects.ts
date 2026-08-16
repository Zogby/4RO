import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { auditLogs, industrialProjectItems, industrialProjects, inventoryMovements, manufacturingOrders, manufacturingOrderStages, products } from "../../drizzle/schema";
import { getDb } from "../db";
import { newExternalId, writeAudit } from "./core";

export async function listIndustrialProjects() {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  return db.select().from(industrialProjects).orderBy(desc(industrialProjects.createdAt)).limit(100);
}

export async function createIndustrialProject(input: { customerId: number; locationId?: number; waterSource?: string; targetOutputPerHour?: number; operatingHoursPerDay?: number; quotedUsd?: number; quotedSyp?: number; actorUserId: number }) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const externalId = newExternalId("prj");
  const displayNumber = `PRJ-${new Date().getUTCFullYear()}-${externalId.slice(-6).toUpperCase()}`;
  await db.insert(industrialProjects).values({ externalId, displayNumber, customerId: input.customerId, locationId: input.locationId, waterSource: input.waterSource, targetOutputPerHour: input.targetOutputPerHour ? String(input.targetOutputPerHour) : undefined, operatingHoursPerDay: input.operatingHoursPerDay ? String(input.operatingHoursPerDay) : undefined, quotedUsd: String(input.quotedUsd ?? 0), quotedSyp: String(input.quotedSyp ?? 0), createdByUserId: input.actorUserId });
  const project = (await db.select().from(industrialProjects).where(eq(industrialProjects.externalId, externalId)).limit(1))[0];
  await writeAudit({ actorUserId: input.actorUserId, action: "project.create", entityType: "industrial_project", entityExternalId: externalId, afterData: { customerId: input.customerId, displayNumber } });
  return project;
}

export async function addIndustrialProjectItem(input: { projectExternalId: string; productId?: number; description: string; quantityPlanned?: number; actorUserId: number }) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const project = (await db.select().from(industrialProjects).where(eq(industrialProjects.externalId, input.projectExternalId)).limit(1))[0];
  if (!project) throw new Error("المشروع غير موجود");
  const product = input.productId ? (await db.select().from(products).where(eq(products.id, input.productId)).limit(1))[0] : undefined;
  await db.insert(industrialProjectItems).values({ projectId: project.id, productId: input.productId, description: input.description.trim() || product?.name || "مكوّن مخصص", quantityPlanned: String(input.quantityPlanned ?? 1), estimatedUnitCostUsd: product?.purchaseCostUsd ?? "0", estimatedUnitCostSyp: product?.purchaseCostSyp ?? "0" });
  return { ok: true };
}

export async function getIndustrialProject(externalId: string) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const project = (await db.select().from(industrialProjects).where(eq(industrialProjects.externalId, externalId)).limit(1))[0];
  if (!project) throw new Error("المشروع غير موجود");
  const items = await db.select().from(industrialProjectItems).where(eq(industrialProjectItems.projectId, project.id));
  const orders = await db.select().from(manufacturingOrders).where(eq(manufacturingOrders.projectId, project.id)).orderBy(desc(manufacturingOrders.createdAt));
  const stages = orders.length ? await db.select().from(manufacturingOrderStages).where(inArray(manufacturingOrderStages.orderId, orders.map(order => order.id))).orderBy(asc(manufacturingOrderStages.position)) : [];
  return { project, items, manufacturingOrders: orders.map(order => ({ ...order, stages: stages.filter(stage => stage.orderId === order.id) })) };
}

export const DEFAULT_MANUFACTURING_STAGES = ["تجهيز المكونات", "تجميع المنظومة", "اختبار الجودة", "التجهيز للتركيب"];

export function normalizedManufacturingStages(stages?: string[]) {
  const normalized = Array.from(new Set((stages ?? []).map(stage => stage.trim()).filter(Boolean))).slice(0, 12);
  return normalized.length ? normalized : DEFAULT_MANUFACTURING_STAGES;
}

export async function createManufacturingOrder(input: { projectExternalId: string; plannedStartAt?: Date; notes?: string; stages?: string[]; actorUserId: number }) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  return db.transaction(async tx => {
    const project = (await tx.select().from(industrialProjects).where(eq(industrialProjects.externalId, input.projectExternalId)).limit(1))[0];
    if (!project) throw new Error("المشروع غير موجود");
    if (!["approved", "manufacturing"].includes(project.status)) throw new Error("يجب اعتماد المشروع قبل فتح أمر تصنيع");
    const openOrder = (await tx.select({ id: manufacturingOrders.id }).from(manufacturingOrders).where(and(eq(manufacturingOrders.projectId, project.id), inArray(manufacturingOrders.status, ["planned", "in_progress", "paused"]))).limit(1))[0];
    if (openOrder) throw new Error("يوجد أمر تصنيع مفتوح لهذا المشروع");
    const externalId = newExternalId("mfg");
    const displayNumber = `MFG-${new Date().getUTCFullYear()}-${externalId.slice(-6).toUpperCase()}`;
    const stages = normalizedManufacturingStages(input.stages);
    await tx.insert(manufacturingOrders).values({ externalId, displayNumber, projectId: project.id, plannedStartAt: input.plannedStartAt, notes: input.notes?.trim() || null, createdByUserId: input.actorUserId });
    const order = (await tx.select().from(manufacturingOrders).where(eq(manufacturingOrders.externalId, externalId)).limit(1))[0];
    if (!order) throw new Error("تعذر حفظ أمر التصنيع");
    await tx.insert(manufacturingOrderStages).values(stages.map((name, index) => ({ orderId: order.id, position: index + 1, name })));
    await tx.update(industrialProjects).set({ status: "manufacturing" }).where(eq(industrialProjects.id, project.id));
    await tx.insert(auditLogs).values({ actorUserId: input.actorUserId, action: "manufacturing_order.create", entityType: "manufacturing_order", entityExternalId: externalId, afterData: { projectExternalId: project.externalId, displayNumber, stages, plannedStartAt: input.plannedStartAt ?? null } });
    return { externalId, displayNumber, stageCount: stages.length };
  });
}

export async function updateManufacturingOrderStatus(input: { externalId: string; status: "planned" | "in_progress" | "paused" | "completed" | "cancelled"; notes?: string; actorUserId: number }) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const order = (await db.select().from(manufacturingOrders).where(eq(manufacturingOrders.externalId, input.externalId)).limit(1))[0];
  if (!order) throw new Error("أمر التصنيع غير موجود");
  if (order.status === "cancelled" || order.status === "completed") throw new Error("لا يمكن تعديل أمر تصنيع منتهٍ");
  const now = new Date();
  const changes = { status: input.status, ...(input.notes !== undefined ? { notes: input.notes.trim() || null } : {}), ...(input.status === "in_progress" && !order.startedAt ? { startedAt: now } : {}), ...(input.status === "completed" ? { completedAt: now } : {}) };
  await db.update(manufacturingOrders).set(changes).where(eq(manufacturingOrders.id, order.id));
  await writeAudit({ actorUserId: input.actorUserId, action: "manufacturing_order.status.update", entityType: "manufacturing_order", entityExternalId: order.externalId, beforeData: { status: order.status, notes: order.notes }, afterData: changes });
  return { ...order, ...changes };
}

export async function updateManufacturingStage(input: { orderExternalId: string; stageId: number; status: "pending" | "in_progress" | "completed" | "skipped"; notes?: string; actorUserId: number }) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const order = (await db.select().from(manufacturingOrders).where(eq(manufacturingOrders.externalId, input.orderExternalId)).limit(1))[0];
  if (!order) throw new Error("أمر التصنيع غير موجود");
  if (["completed", "cancelled"].includes(order.status)) throw new Error("لا يمكن تعديل مراحل أمر منتهٍ");
  const stage = (await db.select().from(manufacturingOrderStages).where(and(eq(manufacturingOrderStages.id, input.stageId), eq(manufacturingOrderStages.orderId, order.id))).limit(1))[0];
  if (!stage) throw new Error("مرحلة التصنيع غير موجودة");
  const now = new Date();
  const changes = { status: input.status, ...(input.notes !== undefined ? { notes: input.notes.trim() || null } : {}), ...(input.status === "in_progress" && !stage.startedAt ? { startedAt: now } : {}), ...(input.status === "completed" ? { completedAt: now } : {}) };
  await db.update(manufacturingOrderStages).set(changes).where(eq(manufacturingOrderStages.id, stage.id));
  await writeAudit({ actorUserId: input.actorUserId, action: "manufacturing_order.stage.update", entityType: "manufacturing_order", entityExternalId: order.externalId, beforeData: { stageId: stage.id, status: stage.status, notes: stage.notes }, afterData: { stageId: stage.id, ...changes } });
  return { ...stage, ...changes };
}

export async function updateIndustrialProjectStatus(input: { externalId: string; status: "inquiry" | "quoted" | "approved" | "manufacturing" | "installed" | "delivered" | "cancelled"; actorUserId: number }) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const project = (await db.select().from(industrialProjects).where(eq(industrialProjects.externalId, input.externalId)).limit(1))[0];
  if (!project) throw new Error("المشروع غير موجود");
  await db.update(industrialProjects).set({ status: input.status }).where(eq(industrialProjects.id, project.id));
  await writeAudit({ actorUserId: input.actorUserId, action: "project.status.update", entityType: "industrial_project", entityExternalId: input.externalId, beforeData: { status: project.status }, afterData: { status: input.status } });
}

export function validateIndustrialProjectQuote(quotedUsd: number, quotedSyp: number, warrantyUntil?: Date) {
  if (!Number.isFinite(quotedUsd) || quotedUsd < 0 || !Number.isFinite(quotedSyp) || quotedSyp < 0) throw new Error("قيم عرض السعر غير صالحة");
  if (warrantyUntil && Number.isNaN(warrantyUntil.getTime())) throw new Error("تاريخ الضمان غير صالح");
  return { quotedUsd, quotedSyp, warrantyUntil };
}

export async function updateIndustrialProjectQuote(input: { externalId: string; quotedUsd: number; quotedSyp: number; warrantyUntil?: Date; actorUserId: number }) {
  validateIndustrialProjectQuote(input.quotedUsd, input.quotedSyp, input.warrantyUntil);
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const project = (await db.select().from(industrialProjects).where(eq(industrialProjects.externalId, input.externalId)).limit(1))[0];
  if (!project) throw new Error("المشروع غير موجود");
  await db.update(industrialProjects).set({ quotedUsd: String(input.quotedUsd), quotedSyp: String(input.quotedSyp), warrantyUntil: input.warrantyUntil }).where(eq(industrialProjects.id, project.id));
  await writeAudit({ actorUserId: input.actorUserId, action: "project.quote.update", entityType: "industrial_project", entityExternalId: input.externalId, beforeData: { quotedUsd: project.quotedUsd, quotedSyp: project.quotedSyp, warrantyUntil: project.warrantyUntil }, afterData: { quotedUsd: input.quotedUsd, quotedSyp: input.quotedSyp, warrantyUntil: input.warrantyUntil ?? null } });
  return { ok: true };
}

export async function withdrawIndustrialProjectItem(input: { projectExternalId: string; itemId: number; quantity: number; actorUserId: number }) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  return db.transaction(async tx => {
    const project = (await tx.select().from(industrialProjects).where(eq(industrialProjects.externalId, input.projectExternalId)).limit(1))[0];
    if (!project) throw new Error("المشروع غير موجود");
    if (!["approved", "manufacturing", "installed"].includes(project.status)) throw new Error("لا يمكن سحب مكونات قبل اعتماد المشروع");
    const item = (await tx.select().from(industrialProjectItems).where(eq(industrialProjectItems.id, input.itemId)).limit(1))[0];
    if (!item || item.projectId !== project.id) throw new Error("بند المشروع غير موجود");
    if (!item.productId) throw new Error("لا يمكن سحب بند غير مرتبط بصنف مخزني");
    const product = (await tx.select().from(products).where(eq(products.id, item.productId)).limit(1))[0];
    if (!product) throw new Error("الصنف غير موجود");
    const balance = Number((await tx.select({ value: sql<string>`coalesce(sum(${inventoryMovements.quantityDelta}), 0)` }).from(inventoryMovements).where(eq(inventoryMovements.productId, product.id)))[0]?.value ?? 0);
    if (!product.allowNegativeStock && balance < input.quantity) throw new Error(`المخزون غير كافٍ للصنف: ${product.name}`);
    await tx.insert(inventoryMovements).values({ externalId: newExternalId("mov"), productId: product.id, movementType: "project_withdrawal", quantityDelta: String(-input.quantity), unitCostUsd: product.purchaseCostUsd, unitCostSyp: product.purchaseCostSyp, referenceType: "industrial_project", referenceExternalId: project.externalId, createdByUserId: input.actorUserId });
    await tx.update(industrialProjectItems).set({ quantityWithdrawn: String(Number(item.quantityWithdrawn) + input.quantity) }).where(eq(industrialProjectItems.id, item.id));
    await tx.update(industrialProjects).set({ actualCostUsd: String(Number(project.actualCostUsd) + Number(product.purchaseCostUsd) * input.quantity), actualCostSyp: String(Number(project.actualCostSyp) + Number(product.purchaseCostSyp) * input.quantity) }).where(eq(industrialProjects.id, project.id));
    await tx.insert(auditLogs).values({ actorUserId: input.actorUserId, action: "project.component.withdraw", entityType: "industrial_project", entityExternalId: project.externalId, afterData: { itemId: item.id, productId: product.id, quantity: input.quantity } });
    return { ok: true };
  });
}
