import {
  bigint,
  boolean,
  decimal,
  index,
  int,
  json,
  longtext,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";
import { users } from "./schema";

const syncState = mysqlEnum("syncState", ["synced", "pending", "conflict", "failed"]);
const currencyCode = mysqlEnum("currencyCode", ["USD", "SYP"]);

export const businessRoles = mysqlTable("business_roles", {
  id: int("id").autoincrement().primaryKey(),
  code: mysqlEnum("code", ["owner", "sales", "technician", "inventory", "custom"]).notNull(),
  name: varchar("name", { length: 120 }).notNull(),
  permissions: json("permissions").$type<string[]>().notNull(),
  isSystem: boolean("isSystem").default(false).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => [uniqueIndex("business_roles_code_unique").on(t.code)]);

export const userRoleAssignments = mysqlTable("user_role_assignments", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().references(() => users.id),
  roleId: int("roleId").notNull().references(() => businessRoles.id),
  assignedByUserId: int("assignedByUserId").references(() => users.id),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, t => [uniqueIndex("user_role_assignments_unique").on(t.userId, t.roleId)]);

export const appSettings = mysqlTable("app_settings", {
  id: int("id").autoincrement().primaryKey(),
  key: varchar("key", { length: 160 }).notNull(),
  value: json("value").$type<unknown>().notNull(),
  description: text("description"),
  updatedByUserId: int("updatedByUserId").references(() => users.id),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => [uniqueIndex("app_settings_key_unique").on(t.key)]);

export const auditLogs = mysqlTable("audit_logs", {
  id: bigint("id", { mode: "number" }).autoincrement().primaryKey(),
  actorUserId: int("actorUserId").references(() => users.id),
  actorDeviceId: varchar("actorDeviceId", { length: 80 }),
  action: varchar("action", { length: 120 }).notNull(),
  entityType: varchar("entityType", { length: 80 }).notNull(),
  entityExternalId: varchar("entityExternalId", { length: 64 }),
  beforeData: json("beforeData").$type<unknown>(),
  afterData: json("afterData").$type<unknown>(),
  reason: text("reason"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, t => [index("audit_entity_index").on(t.entityType, t.entityExternalId), index("audit_actor_index").on(t.actorUserId)]);

export const customers = mysqlTable("customers", {
  id: int("id").autoincrement().primaryKey(),
  externalId: varchar("externalId", { length: 64 }).notNull(),
  name: varchar("name", { length: 200 }).notNull(),
  phoneNormalized: varchar("phoneNormalized", { length: 32 }).notNull(),
  additionalPhones: json("additionalPhones").$type<string[]>(),
  area: varchar("area", { length: 120 }),
  addressDescription: text("addressDescription"),
  landmark: varchar("landmark", { length: 180 }),
  notesInternal: text("notesInternal"),
  notificationPreference: mysqlEnum("notificationPreference", ["telegram", "whatsapp", "both", "none"]).default("none").notNull(),
  status: mysqlEnum("customerStatus", ["active", "archived"]).default("active").notNull(),
  duplicateOverride: boolean("duplicateOverride").default(false).notNull(),
  createdByUserId: int("createdByUserId").references(() => users.id),
  syncStatus: syncState.default("synced").notNull(),
  archivedAt: timestamp("archivedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => [uniqueIndex("customers_external_id_unique").on(t.externalId), index("customers_phone_index").on(t.phoneNormalized), index("customers_name_index").on(t.name)]);

export const customerLocations = mysqlTable("customer_locations", {
  id: int("id").autoincrement().primaryKey(),
  externalId: varchar("externalId", { length: 64 }).notNull(),
  customerId: int("customerId").notNull().references(() => customers.id),
  label: varchar("label", { length: 120 }).notNull(),
  latitude: decimal("latitude", { precision: 10, scale: 7 }),
  longitude: decimal("longitude", { precision: 10, scale: 7 }),
  accuracyMeters: decimal("accuracyMeters", { precision: 10, scale: 2 }),
  addressDescription: text("addressDescription"),
  landmark: varchar("landmark", { length: 180 }),
  source: mysqlEnum("locationSource", ["manual", "device", "telegram"]).default("manual").notNull(),
  isCurrent: boolean("isCurrent").default(true).notNull(),
  capturedAt: timestamp("capturedAt"),
  createdByUserId: int("createdByUserId").references(() => users.id),
  syncStatus: syncState.default("synced").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => [uniqueIndex("customer_locations_external_id_unique").on(t.externalId), index("customer_locations_customer_index").on(t.customerId)]);

export const devices = mysqlTable("devices", {
  id: int("id").autoincrement().primaryKey(),
  externalId: varchar("externalId", { length: 64 }).notNull(),
  customerId: int("customerId").notNull().references(() => customers.id),
  locationId: int("locationId").references(() => customerLocations.id),
  kind: mysqlEnum("deviceKind", ["home", "industrial", "unspecified"]).default("unspecified").notNull(),
  displayName: varchar("displayName", { length: 180 }).notNull(),
  stagesCount: int("stagesCount"),
  brand: varchar("brand", { length: 120 }),
  model: varchar("model", { length: 120 }),
  capacityGpd: int("capacityGpd"),
  serialNumber: varchar("serialNumber", { length: 160 }),
  qrCode: varchar("qrCode", { length: 160 }).notNull(),
  installedAt: timestamp("installedAt"),
  warrantyUntil: timestamp("warrantyUntil"),
  tdsBefore: decimal("tdsBefore", { precision: 10, scale: 2 }),
  tdsAfter: decimal("tdsAfter", { precision: 10, scale: 2 }),
  operatingPressure: decimal("operatingPressure", { precision: 10, scale: 2 }),
  status: mysqlEnum("deviceStatus", ["active", "inactive", "removed"]).default("active").notNull(),
  notesInternal: text("notesInternal"),
  createdByUserId: int("createdByUserId").references(() => users.id),
  syncStatus: syncState.default("synced").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => [uniqueIndex("devices_external_id_unique").on(t.externalId), uniqueIndex("devices_qr_code_unique").on(t.qrCode), index("devices_customer_index").on(t.customerId)]);

export const productCategories = mysqlTable("product_categories", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 140 }).notNull(),
  parentId: int("parentId"),
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const products = mysqlTable("products", {
  id: int("id").autoincrement().primaryKey(),
  externalId: varchar("externalId", { length: 64 }).notNull(),
  name: varchar("name", { length: 220 }).notNull(),
  technicalName: varchar("technicalName", { length: 220 }),
  categoryId: int("categoryId").references(() => productCategories.id),
  barcode: varchar("barcode", { length: 160 }),
  qrCode: varchar("qrCode", { length: 160 }),
  unit: varchar("unit", { length: 32 }).default("قطعة").notNull(),
  reorderLevel: decimal("reorderLevel", { precision: 12, scale: 3 }).default("0").notNull(),
  storageLocation: varchar("storageLocation", { length: 120 }),
  pricingMethod: mysqlEnum("pricingMethod", ["usd_only", "syp_only", "independent", "automatic"]).default("usd_only").notNull(),
  purchaseCostUsd: decimal("purchaseCostUsd", { precision: 16, scale: 2 }).default("0").notNull(),
  purchaseCostSyp: decimal("purchaseCostSyp", { precision: 18, scale: 2 }).default("0").notNull(),
  salePriceUsd: decimal("salePriceUsd", { precision: 16, scale: 2 }).default("0").notNull(),
  salePriceSyp: decimal("salePriceSyp", { precision: 18, scale: 2 }).default("0").notNull(),
  replacementMonths: int("replacementMonths"),
  isStockTracked: boolean("isStockTracked").default(true).notNull(),
  allowNegativeStock: boolean("allowNegativeStock").default(false).notNull(),
  status: mysqlEnum("productStatus", ["active", "inactive", "unavailable", "needs_review"]).default("active").notNull(),
  imageKey: varchar("imageKey", { length: 512 }),
  createdByUserId: int("createdByUserId").references(() => users.id),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => [uniqueIndex("products_external_id_unique").on(t.externalId), index("products_name_index").on(t.name)]);

/** وحدات مفردة من صنف مخزني؛ تستخدم عندما يملك المنتج رقماً تسلسلياً فعلياً. */
export const inventoryUnits = mysqlTable("inventory_units", {
  id: int("id").autoincrement().primaryKey(),
  externalId: varchar("externalId", { length: 64 }).notNull(),
  productId: int("productId").notNull().references(() => products.id),
  serialNumber: varchar("serialNumber", { length: 160 }).notNull(),
  status: mysqlEnum("inventoryUnitStatus", ["available", "reserved", "installed", "returned", "void"]).default("available").notNull(),
  receivedAt: timestamp("receivedAt").defaultNow().notNull(),
  installedAt: timestamp("installedAt"),
  createdByUserId: int("createdByUserId").references(() => users.id),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => [
  uniqueIndex("inventory_units_external_id_unique").on(t.externalId),
  uniqueIndex("inventory_units_product_serial_unique").on(t.productId, t.serialNumber),
  index("inventory_units_search_index").on(t.serialNumber, t.status),
]);

export const deviceComponents = mysqlTable("device_components", {
  id: int("id").autoincrement().primaryKey(),
  externalId: varchar("externalId", { length: 64 }).notNull(),
  deviceId: int("deviceId").notNull().references(() => devices.id),
  stageNumber: int("stageNumber"),
  productId: int("productId").references(() => products.id),
  displayName: varchar("displayName", { length: 220 }).notNull(),
  installedAt: timestamp("installedAt"),
  replacementMonths: int("replacementMonths"),
  nextReplacementAt: timestamp("nextReplacementAt"),
  status: mysqlEnum("componentStatus", ["active", "replaced", "removed"]).default("active").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => [uniqueIndex("device_components_external_id_unique").on(t.externalId), index("device_components_due_index").on(t.nextReplacementAt)]);

export const appointments = mysqlTable("appointments", {
  id: int("id").autoincrement().primaryKey(),
  externalId: varchar("externalId", { length: 64 }).notNull(),
  customerId: int("customerId").notNull().references(() => customers.id),
  deviceId: int("deviceId").references(() => devices.id),
  locationId: int("locationId").references(() => customerLocations.id),
  assignedUserId: int("assignedUserId").references(() => users.id),
  serviceType: varchar("serviceType", { length: 120 }),
  scheduledAt: timestamp("scheduledAt"),
  status: mysqlEnum("appointmentStatus", ["new", "pending_confirmation", "confirmed", "on_the_way", "in_progress", "completed", "postponed", "cancelled", "no_show"]).default("new").notNull(),
  previousAppointmentId: int("previousAppointmentId"),
  rescheduleReason: text("rescheduleReason"),
  notesInternal: text("notesInternal"),
  createdByUserId: int("createdByUserId").references(() => users.id),
  syncStatus: syncState.default("synced").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => [uniqueIndex("appointments_external_id_unique").on(t.externalId), index("appointments_schedule_index").on(t.scheduledAt, t.status)]);

export const maintenanceJobs = mysqlTable("maintenance_jobs", {
  id: int("id").autoincrement().primaryKey(),
  externalId: varchar("externalId", { length: 64 }).notNull(),
  /** رقم قابل للقراءة، ينشأ بعد حفظ المسودة ويستخدم في الواجهة والفواتير. */
  displayNumber: varchar("displayNumber", { length: 100 }),
  customerId: int("customerId").notNull().references(() => customers.id),
  deviceId: int("deviceId").references(() => devices.id),
  locationId: int("locationId").references(() => customerLocations.id),
  appointmentId: int("appointmentId").references(() => appointments.id),
  technicianUserId: int("technicianUserId").references(() => users.id),
  servicePlace: mysqlEnum("servicePlace", ["shop", "home", "unspecified"]).default("unspecified").notNull(),
  status: mysqlEnum("maintenanceStatus", ["draft", "in_progress", "approved", "postponed", "cancelled"]).default("draft").notNull(),
  reason: text("reason"),
  tdsBefore: decimal("tdsBefore", { precision: 10, scale: 2 }),
  tdsAfter: decimal("tdsAfter", { precision: 10, scale: 2 }),
  pressureBefore: decimal("pressureBefore", { precision: 10, scale: 2 }),
  pressureAfter: decimal("pressureAfter", { precision: 10, scale: 2 }),
  laborUsd: decimal("laborUsd", { precision: 16, scale: 2 }).default("0").notNull(),
  laborSyp: decimal("laborSyp", { precision: 18, scale: 2 }).default("0").notNull(),
  discountUsd: decimal("discountUsd", { precision: 16, scale: 2 }).default("0").notNull(),
  discountSyp: decimal("discountSyp", { precision: 18, scale: 2 }).default("0").notNull(),
  notesBefore: text("notesBefore"),
  notesAfter: text("notesAfter"),
  approvedAt: timestamp("approvedAt"),
  approvedByUserId: int("approvedByUserId").references(() => users.id),
  syncStatus: syncState.default("synced").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => [uniqueIndex("maintenance_jobs_external_id_unique").on(t.externalId), uniqueIndex("maintenance_jobs_display_number_unique").on(t.displayNumber), index("maintenance_jobs_status_index").on(t.status)]);

export const maintenanceItems = mysqlTable("maintenance_items", {
  id: int("id").autoincrement().primaryKey(),
  maintenanceJobId: int("maintenanceJobId").notNull().references(() => maintenanceJobs.id),
  productId: int("productId").references(() => products.id),
  inventoryUnitId: int("inventoryUnitId").references(() => inventoryUnits.id),
  description: varchar("description", { length: 300 }).notNull(),
  quantity: decimal("quantity", { precision: 12, scale: 3 }).default("1").notNull(),
  unitPriceUsd: decimal("unitPriceUsd", { precision: 16, scale: 2 }).default("0").notNull(),
  unitPriceSyp: decimal("unitPriceSyp", { precision: 18, scale: 2 }).default("0").notNull(),
  replacementMonths: int("replacementMonths"),
  /** المرحلة المقصودة عند استبدال قطعة RO؛ تبقى فارغة لبنود غير مرتبطة بمرحلة. */
  stageNumber: int("stageNumber"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const files = mysqlTable("files", {
  id: int("id").autoincrement().primaryKey(),
  externalId: varchar("externalId", { length: 64 }).notNull(),
  storageKey: varchar("storageKey", { length: 512 }).notNull(),
  originalName: varchar("originalName", { length: 260 }).notNull(),
  mimeType: varchar("mimeType", { length: 120 }).notNull(),
  sizeBytes: int("sizeBytes").notNull(),
  entityType: varchar("entityType", { length: 80 }).notNull(),
  entityExternalId: varchar("entityExternalId", { length: 64 }).notNull(),
  isPrimary: boolean("isPrimary").default(false).notNull(),
  customerId: int("customerId").references(() => customers.id),
  deviceId: int("deviceId").references(() => devices.id),
  maintenanceJobId: int("maintenanceJobId").references(() => maintenanceJobs.id),
  uploadedByUserId: int("uploadedByUserId").references(() => users.id),
  capturedAt: timestamp("capturedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, t => [uniqueIndex("files_external_id_unique").on(t.externalId), index("files_entity_index").on(t.entityType, t.entityExternalId), index("files_maintenance_index").on(t.maintenanceJobId), index("files_device_index").on(t.deviceId), index("files_customer_index").on(t.customerId)]);

export const suppliers = mysqlTable("suppliers", {
  id: int("id").autoincrement().primaryKey(),
  externalId: varchar("externalId", { length: 64 }).notNull(),
  name: varchar("name", { length: 200 }).notNull(),
  phone: varchar("phone", { length: 32 }),
  address: text("address"),
  notes: text("notes"),
  status: mysqlEnum("supplierStatus", ["active", "archived"]).default("active").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => [uniqueIndex("suppliers_external_id_unique").on(t.externalId)]);

export const purchaseOrders = mysqlTable("purchase_orders", {
  id: int("id").autoincrement().primaryKey(),
  externalId: varchar("externalId", { length: 64 }).notNull(),
  supplierId: int("supplierId").references(() => suppliers.id),
  displayNumber: varchar("displayNumber", { length: 100 }).notNull(),
  status: mysqlEnum("purchaseStatus", ["draft", "ordered", "partial_received", "received", "cancelled"]).default("draft").notNull(),
  exchangeRateSnapshot: decimal("exchangeRateSnapshot", { precision: 18, scale: 4 }),
  roundingSypSnapshot: int("roundingSypSnapshot").default(0).notNull(),
  totalUsd: decimal("totalUsd", { precision: 16, scale: 2 }).default("0").notNull(),
  totalSyp: decimal("totalSyp", { precision: 18, scale: 2 }).default("0").notNull(),
  paidUsd: decimal("paidUsd", { precision: 16, scale: 2 }).default("0").notNull(),
  paidSyp: decimal("paidSyp", { precision: 18, scale: 2 }).default("0").notNull(),
  receivedAt: timestamp("receivedAt"),
  createdByUserId: int("createdByUserId").references(() => users.id),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => [uniqueIndex("purchase_orders_external_id_unique").on(t.externalId), uniqueIndex("purchase_orders_number_unique").on(t.displayNumber)]);

export const purchaseOrderItems = mysqlTable("purchase_order_items", {
  id: int("id").autoincrement().primaryKey(),
  purchaseOrderId: int("purchaseOrderId").notNull().references(() => purchaseOrders.id),
  productId: int("productId").notNull().references(() => products.id),
  quantityOrdered: decimal("quantityOrdered", { precision: 12, scale: 3 }).notNull(),
  quantityReceived: decimal("quantityReceived", { precision: 12, scale: 3 }).default("0").notNull(),
  unitCostUsd: decimal("unitCostUsd", { precision: 16, scale: 2 }).default("0").notNull(),
  unitCostSyp: decimal("unitCostSyp", { precision: 18, scale: 2 }).default("0").notNull(),
});

export const inventoryMovements = mysqlTable("inventory_movements", {
  id: bigint("id", { mode: "number" }).autoincrement().primaryKey(),
  externalId: varchar("externalId", { length: 64 }).notNull(),
  productId: int("productId").notNull().references(() => products.id),
  movementType: mysqlEnum("movementType", ["purchase", "sale", "maintenance", "customer_return", "supplier_return", "damage", "adjustment", "transfer", "sample", "project_withdrawal"]).notNull(),
  quantityDelta: decimal("quantityDelta", { precision: 12, scale: 3 }).notNull(),
  unitCostUsd: decimal("unitCostUsd", { precision: 16, scale: 2 }).default("0").notNull(),
  unitCostSyp: decimal("unitCostSyp", { precision: 18, scale: 2 }).default("0").notNull(),
  referenceType: varchar("referenceType", { length: 80 }),
  referenceExternalId: varchar("referenceExternalId", { length: 64 }),
  note: text("note"),
  createdByUserId: int("createdByUserId").references(() => users.id),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, t => [uniqueIndex("inventory_movements_external_id_unique").on(t.externalId), index("inventory_movements_product_index").on(t.productId, t.createdAt)]);

export const invoices = mysqlTable("invoices", {
  id: int("id").autoincrement().primaryKey(),
  externalId: varchar("externalId", { length: 64 }).notNull(),
  displayNumber: varchar("displayNumber", { length: 100 }).notNull(),
  customerId: int("customerId").notNull().references(() => customers.id),
  deviceId: int("deviceId").references(() => devices.id),
  maintenanceJobId: int("maintenanceJobId").references(() => maintenanceJobs.id),
  industrialProjectId: int("industrialProjectId"),
  kind: mysqlEnum("invoiceKind", ["sale", "maintenance", "project", "credit_note"]).notNull(),
  status: mysqlEnum("invoiceStatus", ["draft", "approved", "cancelled", "credited"]).default("draft").notNull(),
  exchangeRateSnapshot: decimal("exchangeRateSnapshot", { precision: 18, scale: 4 }),
  roundingSypSnapshot: int("roundingSypSnapshot").default(0).notNull(),
  subtotalUsd: decimal("subtotalUsd", { precision: 16, scale: 2 }).default("0").notNull(),
  subtotalSyp: decimal("subtotalSyp", { precision: 18, scale: 2 }).default("0").notNull(),
  discountUsd: decimal("discountUsd", { precision: 16, scale: 2 }).default("0").notNull(),
  discountSyp: decimal("discountSyp", { precision: 18, scale: 2 }).default("0").notNull(),
  totalUsd: decimal("totalUsd", { precision: 16, scale: 2 }).default("0").notNull(),
  totalSyp: decimal("totalSyp", { precision: 18, scale: 2 }).default("0").notNull(),
  paidUsd: decimal("paidUsd", { precision: 16, scale: 2 }).default("0").notNull(),
  paidSyp: decimal("paidSyp", { precision: 18, scale: 2 }).default("0").notNull(),
  printSize: mysqlEnum("invoicePrintSize", ["A5", "A4", "80mm", "58mm", "custom"]).default("A5").notNull(),
  pdfFileId: int("pdfFileId").references(() => files.id),
  voidReason: text("voidReason"),
  approvedAt: timestamp("approvedAt"),
  approvedByUserId: int("approvedByUserId").references(() => users.id),
  createdByUserId: int("createdByUserId").references(() => users.id),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => [uniqueIndex("invoices_external_id_unique").on(t.externalId), uniqueIndex("invoices_display_number_unique").on(t.displayNumber), index("invoices_customer_index").on(t.customerId, t.createdAt)]);

export const invoiceItems = mysqlTable("invoice_items", {
  id: int("id").autoincrement().primaryKey(),
  invoiceId: int("invoiceId").notNull().references(() => invoices.id),
  productId: int("productId").references(() => products.id),
  description: varchar("description", { length: 300 }).notNull(),
  quantity: decimal("quantity", { precision: 12, scale: 3 }).default("1").notNull(),
  costUsd: decimal("costUsd", { precision: 16, scale: 2 }).default("0").notNull(),
  costSyp: decimal("costSyp", { precision: 18, scale: 2 }).default("0").notNull(),
  unitPriceUsd: decimal("unitPriceUsd", { precision: 16, scale: 2 }).default("0").notNull(),
  unitPriceSyp: decimal("unitPriceSyp", { precision: 18, scale: 2 }).default("0").notNull(),
  discountUsd: decimal("discountUsd", { precision: 16, scale: 2 }).default("0").notNull(),
  discountSyp: decimal("discountSyp", { precision: 18, scale: 2 }).default("0").notNull(),
});

export const payments = mysqlTable("payments", {
  id: int("id").autoincrement().primaryKey(),
  externalId: varchar("externalId", { length: 64 }).notNull(),
  invoiceId: int("invoiceId").references(() => invoices.id),
  customerId: int("customerId").notNull().references(() => customers.id),
  currency: currencyCode.notNull(),
  amount: decimal("amount", { precision: 18, scale: 2 }).notNull(),
  method: mysqlEnum("paymentMethod", ["cash", "transfer", "custom"]).default("cash").notNull(),
  exchangeRateSnapshot: decimal("exchangeRateSnapshot", { precision: 18, scale: 4 }),
  roundingSypSnapshot: int("roundingSypSnapshot").default(0).notNull(),
  status: mysqlEnum("paymentStatus", ["approved", "reversed"]).default("approved").notNull(),
  reversalOfPaymentId: int("reversalOfPaymentId"),
  reason: text("reason"),
  createdByUserId: int("createdByUserId").references(() => users.id),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, t => [uniqueIndex("payments_external_id_unique").on(t.externalId), index("payments_invoice_index").on(t.invoiceId)]);

export const expenses = mysqlTable("expenses", {
  id: int("id").autoincrement().primaryKey(),
  externalId: varchar("externalId", { length: 64 }).notNull(),
  category: varchar("category", { length: 120 }).notNull(),
  currency: currencyCode.notNull(),
  amount: decimal("amount", { precision: 18, scale: 2 }).notNull(),
  exchangeRateSnapshot: decimal("exchangeRateSnapshot", { precision: 18, scale: 4 }),
  roundingSypSnapshot: int("roundingSypSnapshot").default(0).notNull(),
  description: text("description"),
  paidAt: timestamp("paidAt").defaultNow().notNull(),
  createdByUserId: int("createdByUserId").references(() => users.id),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, t => [uniqueIndex("expenses_external_id_unique").on(t.externalId)]);

export const exchangeRateHistory = mysqlTable("exchange_rate_history", {
  id: int("id").autoincrement().primaryKey(),
  externalId: varchar("externalId", { length: 64 }).notNull(),
  usdToSyp: decimal("usdToSyp", { precision: 18, scale: 4 }).notNull(),
  roundingSyp: int("roundingSyp").default(0).notNull(),
  note: text("note"),
  createdByUserId: int("createdByUserId").references(() => users.id),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, t => [uniqueIndex("exchange_rate_history_external_id_unique").on(t.externalId), index("exchange_rate_history_created_index").on(t.createdAt)]);

export const cashMovements = mysqlTable("cash_movements", {
  id: bigint("id", { mode: "number" }).autoincrement().primaryKey(),
  externalId: varchar("externalId", { length: 64 }).notNull(),
  type: mysqlEnum("cashMovementType", ["receipt", "payment", "owner_withdrawal", "deposit", "adjustment"]).notNull(),
  currency: currencyCode.notNull(),
  amount: decimal("amount", { precision: 18, scale: 2 }).notNull(),
  referenceType: varchar("referenceType", { length: 80 }),
  referenceExternalId: varchar("referenceExternalId", { length: 64 }),
  reason: text("reason"),
  createdByUserId: int("createdByUserId").references(() => users.id),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, t => [uniqueIndex("cash_movements_external_id_unique").on(t.externalId)]);

export const industrialProjects = mysqlTable("industrial_projects", {
  id: int("id").autoincrement().primaryKey(),
  externalId: varchar("externalId", { length: 64 }).notNull(),
  displayNumber: varchar("displayNumber", { length: 100 }).notNull(),
  customerId: int("customerId").notNull().references(() => customers.id),
  locationId: int("locationId").references(() => customerLocations.id),
  status: mysqlEnum("projectStatus", ["inquiry", "quoted", "approved", "manufacturing", "installed", "delivered", "cancelled"]).default("inquiry").notNull(),
  waterSource: text("waterSource"),
  waterAnalysis: json("waterAnalysis").$type<Record<string, unknown>>(),
  targetOutputPerHour: decimal("targetOutputPerHour", { precision: 14, scale: 2 }),
  operatingHoursPerDay: decimal("operatingHoursPerDay", { precision: 8, scale: 2 }),
  estimatedCostUsd: decimal("estimatedCostUsd", { precision: 16, scale: 2 }).default("0").notNull(),
  estimatedCostSyp: decimal("estimatedCostSyp", { precision: 18, scale: 2 }).default("0").notNull(),
  actualCostUsd: decimal("actualCostUsd", { precision: 16, scale: 2 }).default("0").notNull(),
  actualCostSyp: decimal("actualCostSyp", { precision: 18, scale: 2 }).default("0").notNull(),
  quotedUsd: decimal("quotedUsd", { precision: 16, scale: 2 }).default("0").notNull(),
  quotedSyp: decimal("quotedSyp", { precision: 18, scale: 2 }).default("0").notNull(),
  warrantyUntil: timestamp("warrantyUntil"),
  createdByUserId: int("createdByUserId").references(() => users.id),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => [uniqueIndex("industrial_projects_external_id_unique").on(t.externalId), uniqueIndex("industrial_projects_display_number_unique").on(t.displayNumber)]);

export const industrialProjectItems = mysqlTable("industrial_project_items", {
  id: int("id").autoincrement().primaryKey(),
  projectId: int("projectId").notNull().references(() => industrialProjects.id),
  productId: int("productId").references(() => products.id),
  description: varchar("description", { length: 300 }).notNull(),
  quantityPlanned: decimal("quantityPlanned", { precision: 12, scale: 3 }).default("1").notNull(),
  quantityWithdrawn: decimal("quantityWithdrawn", { precision: 12, scale: 3 }).default("0").notNull(),
  estimatedUnitCostUsd: decimal("estimatedUnitCostUsd", { precision: 16, scale: 2 }).default("0").notNull(),
  estimatedUnitCostSyp: decimal("estimatedUnitCostSyp", { precision: 18, scale: 2 }).default("0").notNull(),
});

export const manufacturingOrders = mysqlTable("manufacturing_orders", {
  id: int("id").autoincrement().primaryKey(),
  externalId: varchar("externalId", { length: 64 }).notNull(),
  displayNumber: varchar("displayNumber", { length: 100 }).notNull(),
  projectId: int("projectId").notNull().references(() => industrialProjects.id),
  status: mysqlEnum("manufacturingOrderStatus", ["planned", "in_progress", "paused", "completed", "cancelled"]).default("planned").notNull(),
  plannedStartAt: timestamp("plannedStartAt"),
  startedAt: timestamp("startedAt"),
  completedAt: timestamp("completedAt"),
  notes: text("notes"),
  createdByUserId: int("createdByUserId").references(() => users.id),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => [uniqueIndex("manufacturing_orders_external_id_unique").on(t.externalId), uniqueIndex("manufacturing_orders_display_number_unique").on(t.displayNumber), index("manufacturing_orders_project_index").on(t.projectId, t.createdAt)]);

export const manufacturingOrderStages = mysqlTable("manufacturing_order_stages", {
  id: int("id").autoincrement().primaryKey(),
  orderId: int("orderId").notNull().references(() => manufacturingOrders.id),
  position: int("position").notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  status: mysqlEnum("manufacturingStageStatus", ["pending", "in_progress", "completed", "skipped"]).default("pending").notNull(),
  startedAt: timestamp("startedAt"),
  completedAt: timestamp("completedAt"),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => [index("manufacturing_order_stages_order_index").on(t.orderId, t.position)]);

export const notifications = mysqlTable("notifications", {
  id: int("id").autoincrement().primaryKey(),
  externalId: varchar("externalId", { length: 64 }).notNull(),
  eventType: varchar("eventType", { length: 100 }).notNull(),
  recipientUserId: int("recipientUserId").references(() => users.id),
  customerId: int("customerId").references(() => customers.id),
  channel: mysqlEnum("notificationChannel", ["telegram", "whatsapp_manual", "web"]).notNull(),
  body: text("body").notNull(),
  scheduledAt: timestamp("scheduledAt"),
  status: mysqlEnum("notificationStatus", ["pending", "sent", "failed", "skipped"]).default("pending").notNull(),
  attempts: int("attempts").default(0).notNull(),
  lastError: text("lastError"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  sentAt: timestamp("sentAt"),
}, t => [uniqueIndex("notifications_external_id_unique").on(t.externalId), index("notifications_status_index").on(t.status, t.scheduledAt)]);

export const syncOperations = mysqlTable("sync_operations", {
  id: int("id").autoincrement().primaryKey(),
  operationId: varchar("operationId", { length: 100 }).notNull(),
  deviceId: varchar("deviceId", { length: 100 }).notNull(),
  actorUserId: int("actorUserId").references(() => users.id),
  entityType: varchar("entityType", { length: 80 }).notNull(),
  entityExternalId: varchar("entityExternalId", { length: 64 }).notNull(),
  action: mysqlEnum("syncAction", ["create", "update", "upload", "approve", "void"]).notNull(),
  payload: longtext("payload").notNull(),
  status: syncState.default("pending").notNull(),
  conflictData: json("conflictData").$type<unknown>(),
  attempts: int("attempts").default(0).notNull(),
  appliedAt: timestamp("appliedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, t => [uniqueIndex("sync_operations_operation_id_unique").on(t.operationId), index("sync_operations_entity_index").on(t.entityType, t.entityExternalId), index("sync_operations_actor_device_index").on(t.actorUserId, t.deviceId)]);

export const customerPortalSessions = mysqlTable("customer_portal_sessions", {
  id: int("id").autoincrement().primaryKey(),
  tokenHash: varchar("tokenHash", { length: 128 }).notNull(),
  customerId: int("customerId").notNull().references(() => customers.id),
  ipHash: varchar("ipHash", { length: 128 }),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, t => [uniqueIndex("customer_portal_sessions_token_unique").on(t.tokenHash), index("customer_portal_sessions_customer_index").on(t.customerId)]);

export const telegramLinks = mysqlTable("telegram_links", {
  id: int("id").autoincrement().primaryKey(),
  telegramUserId: varchar("telegramUserId", { length: 32 }).notNull(),
  telegramChatId: varchar("telegramChatId", { length: 32 }).notNull(),
  userId: int("userId").references(() => users.id),
  customerId: int("customerId").references(() => customers.id),
  linkType: mysqlEnum("telegramLinkType", ["owner", "employee", "customer"]).notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, t => [uniqueIndex("telegram_links_user_unique").on(t.telegramUserId, t.linkType)]);

export const telegramConversations = mysqlTable("telegram_conversations", {
  id: int("id").autoincrement().primaryKey(),
  telegramChatId: varchar("telegramChatId", { length: 32 }).notNull(),
  state: varchar("state", { length: 120 }).default("idle").notNull(),
  context: json("context").$type<Record<string, unknown>>(),
  draftEntityType: varchar("draftEntityType", { length: 80 }),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, t => [uniqueIndex("telegram_conversations_chat_unique").on(t.telegramChatId)]);

export const backupRuns = mysqlTable("backup_runs", {
  id: int("id").autoincrement().primaryKey(),
  externalId: varchar("externalId", { length: 64 }).notNull(),
  type: mysqlEnum("backupType", ["daily", "weekly", "manual", "pre_reset"]).notNull(),
  status: mysqlEnum("backupStatus", ["pending", "completed", "failed", "restored_test"]).default("pending").notNull(),
  storageKey: varchar("storageKey", { length: 512 }),
  checksum: varchar("checksum", { length: 128 }),
  notes: text("notes"),
  createdByUserId: int("createdByUserId").references(() => users.id),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  completedAt: timestamp("completedAt"),
}, t => [uniqueIndex("backup_runs_external_id_unique").on(t.externalId)]);
