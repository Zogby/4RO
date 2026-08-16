CREATE TABLE `app_settings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`key` varchar(160) NOT NULL,
	`value` json NOT NULL,
	`description` text,
	`updatedByUserId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `app_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `app_settings_key_unique` UNIQUE(`key`)
);
--> statement-breakpoint
CREATE TABLE `appointments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`externalId` varchar(64) NOT NULL,
	`customerId` int NOT NULL,
	`deviceId` int,
	`locationId` int,
	`assignedUserId` int,
	`serviceType` varchar(120),
	`scheduledAt` timestamp,
	`appointmentStatus` enum('new','pending_confirmation','confirmed','on_the_way','in_progress','completed','postponed','cancelled','no_show') NOT NULL DEFAULT 'new',
	`previousAppointmentId` int,
	`rescheduleReason` text,
	`notesInternal` text,
	`createdByUserId` int,
	`syncState` enum('synced','pending','conflict','failed') NOT NULL DEFAULT 'synced',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `appointments_id` PRIMARY KEY(`id`),
	CONSTRAINT `appointments_external_id_unique` UNIQUE(`externalId`)
);
--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` bigint AUTO_INCREMENT NOT NULL,
	`actorUserId` int,
	`actorDeviceId` varchar(80),
	`action` varchar(120) NOT NULL,
	`entityType` varchar(80) NOT NULL,
	`entityExternalId` varchar(64),
	`beforeData` json,
	`afterData` json,
	`reason` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `audit_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `backup_runs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`externalId` varchar(64) NOT NULL,
	`backupType` enum('daily','weekly','manual','pre_reset') NOT NULL,
	`backupStatus` enum('pending','completed','failed','restored_test') NOT NULL DEFAULT 'pending',
	`storageKey` varchar(512),
	`checksum` varchar(128),
	`notes` text,
	`createdByUserId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`completedAt` timestamp,
	CONSTRAINT `backup_runs_id` PRIMARY KEY(`id`),
	CONSTRAINT `backup_runs_external_id_unique` UNIQUE(`externalId`)
);
--> statement-breakpoint
CREATE TABLE `business_roles` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` enum('owner','sales','technician','inventory','custom') NOT NULL,
	`name` varchar(120) NOT NULL,
	`permissions` json NOT NULL,
	`isSystem` boolean NOT NULL DEFAULT false,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `business_roles_id` PRIMARY KEY(`id`),
	CONSTRAINT `business_roles_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `cash_movements` (
	`id` bigint AUTO_INCREMENT NOT NULL,
	`externalId` varchar(64) NOT NULL,
	`cashMovementType` enum('receipt','payment','owner_withdrawal','deposit','adjustment') NOT NULL,
	`currencyCode` enum('USD','SYP') NOT NULL,
	`amount` decimal(18,2) NOT NULL,
	`referenceType` varchar(80),
	`referenceExternalId` varchar(64),
	`reason` text,
	`createdByUserId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `cash_movements_id` PRIMARY KEY(`id`),
	CONSTRAINT `cash_movements_external_id_unique` UNIQUE(`externalId`)
);
--> statement-breakpoint
CREATE TABLE `customer_locations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`externalId` varchar(64) NOT NULL,
	`customerId` int NOT NULL,
	`label` varchar(120) NOT NULL,
	`latitude` decimal(10,7),
	`longitude` decimal(10,7),
	`accuracyMeters` decimal(10,2),
	`addressDescription` text,
	`landmark` varchar(180),
	`locationSource` enum('manual','device','telegram') NOT NULL DEFAULT 'manual',
	`isCurrent` boolean NOT NULL DEFAULT true,
	`capturedAt` timestamp,
	`createdByUserId` int,
	`syncState` enum('synced','pending','conflict','failed') NOT NULL DEFAULT 'synced',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `customer_locations_id` PRIMARY KEY(`id`),
	CONSTRAINT `customer_locations_external_id_unique` UNIQUE(`externalId`)
);
--> statement-breakpoint
CREATE TABLE `customer_portal_sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tokenHash` varchar(128) NOT NULL,
	`customerId` int NOT NULL,
	`ipHash` varchar(128),
	`expiresAt` timestamp NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `customer_portal_sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `customer_portal_sessions_token_unique` UNIQUE(`tokenHash`)
);
--> statement-breakpoint
CREATE TABLE `customers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`externalId` varchar(64) NOT NULL,
	`name` varchar(200) NOT NULL,
	`phoneNormalized` varchar(32) NOT NULL,
	`additionalPhones` json,
	`area` varchar(120),
	`addressDescription` text,
	`landmark` varchar(180),
	`notesInternal` text,
	`notificationPreference` enum('telegram','whatsapp','both','none') NOT NULL DEFAULT 'none',
	`customerStatus` enum('active','archived') NOT NULL DEFAULT 'active',
	`duplicateOverride` boolean NOT NULL DEFAULT false,
	`createdByUserId` int,
	`syncState` enum('synced','pending','conflict','failed') NOT NULL DEFAULT 'synced',
	`archivedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `customers_id` PRIMARY KEY(`id`),
	CONSTRAINT `customers_external_id_unique` UNIQUE(`externalId`)
);
--> statement-breakpoint
CREATE TABLE `device_components` (
	`id` int AUTO_INCREMENT NOT NULL,
	`externalId` varchar(64) NOT NULL,
	`deviceId` int NOT NULL,
	`productId` int,
	`displayName` varchar(220) NOT NULL,
	`installedAt` timestamp,
	`replacementMonths` int,
	`nextReplacementAt` timestamp,
	`componentStatus` enum('active','replaced','removed') NOT NULL DEFAULT 'active',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `device_components_id` PRIMARY KEY(`id`),
	CONSTRAINT `device_components_external_id_unique` UNIQUE(`externalId`)
);
--> statement-breakpoint
CREATE TABLE `devices` (
	`id` int AUTO_INCREMENT NOT NULL,
	`externalId` varchar(64) NOT NULL,
	`customerId` int NOT NULL,
	`locationId` int,
	`deviceKind` enum('home','industrial','unspecified') NOT NULL DEFAULT 'unspecified',
	`displayName` varchar(180) NOT NULL,
	`stagesCount` int,
	`brand` varchar(120),
	`model` varchar(120),
	`capacityGpd` int,
	`serialNumber` varchar(160),
	`qrCode` varchar(160) NOT NULL,
	`installedAt` timestamp,
	`warrantyUntil` timestamp,
	`tdsBefore` decimal(10,2),
	`tdsAfter` decimal(10,2),
	`operatingPressure` decimal(10,2),
	`deviceStatus` enum('active','inactive','removed') NOT NULL DEFAULT 'active',
	`notesInternal` text,
	`createdByUserId` int,
	`syncState` enum('synced','pending','conflict','failed') NOT NULL DEFAULT 'synced',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `devices_id` PRIMARY KEY(`id`),
	CONSTRAINT `devices_external_id_unique` UNIQUE(`externalId`),
	CONSTRAINT `devices_qr_code_unique` UNIQUE(`qrCode`)
);
--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` int AUTO_INCREMENT NOT NULL,
	`externalId` varchar(64) NOT NULL,
	`category` varchar(120) NOT NULL,
	`currencyCode` enum('USD','SYP') NOT NULL,
	`amount` decimal(18,2) NOT NULL,
	`description` text,
	`paidAt` timestamp NOT NULL DEFAULT (now()),
	`createdByUserId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `expenses_id` PRIMARY KEY(`id`),
	CONSTRAINT `expenses_external_id_unique` UNIQUE(`externalId`)
);
--> statement-breakpoint
CREATE TABLE `files` (
	`id` int AUTO_INCREMENT NOT NULL,
	`externalId` varchar(64) NOT NULL,
	`storageKey` varchar(512) NOT NULL,
	`originalName` varchar(260) NOT NULL,
	`mimeType` varchar(120) NOT NULL,
	`sizeBytes` int NOT NULL,
	`entityType` varchar(80) NOT NULL,
	`entityExternalId` varchar(64) NOT NULL,
	`isPrimary` boolean NOT NULL DEFAULT false,
	`uploadedByUserId` int,
	`capturedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `files_id` PRIMARY KEY(`id`),
	CONSTRAINT `files_external_id_unique` UNIQUE(`externalId`)
);
--> statement-breakpoint
CREATE TABLE `industrial_project_items` (
	`id` int AUTO_INCREMENT NOT NULL,
	`projectId` int NOT NULL,
	`productId` int,
	`description` varchar(300) NOT NULL,
	`quantityPlanned` decimal(12,3) NOT NULL DEFAULT '1',
	`quantityWithdrawn` decimal(12,3) NOT NULL DEFAULT '0',
	`estimatedUnitCostUsd` decimal(16,2) NOT NULL DEFAULT '0',
	`estimatedUnitCostSyp` decimal(18,2) NOT NULL DEFAULT '0',
	CONSTRAINT `industrial_project_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `industrial_projects` (
	`id` int AUTO_INCREMENT NOT NULL,
	`externalId` varchar(64) NOT NULL,
	`displayNumber` varchar(100) NOT NULL,
	`customerId` int NOT NULL,
	`locationId` int,
	`projectStatus` enum('inquiry','quoted','approved','manufacturing','installed','delivered','cancelled') NOT NULL DEFAULT 'inquiry',
	`waterSource` text,
	`waterAnalysis` json,
	`targetOutputPerHour` decimal(14,2),
	`operatingHoursPerDay` decimal(8,2),
	`estimatedCostUsd` decimal(16,2) NOT NULL DEFAULT '0',
	`estimatedCostSyp` decimal(18,2) NOT NULL DEFAULT '0',
	`actualCostUsd` decimal(16,2) NOT NULL DEFAULT '0',
	`actualCostSyp` decimal(18,2) NOT NULL DEFAULT '0',
	`quotedUsd` decimal(16,2) NOT NULL DEFAULT '0',
	`quotedSyp` decimal(18,2) NOT NULL DEFAULT '0',
	`warrantyUntil` timestamp,
	`createdByUserId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `industrial_projects_id` PRIMARY KEY(`id`),
	CONSTRAINT `industrial_projects_external_id_unique` UNIQUE(`externalId`),
	CONSTRAINT `industrial_projects_display_number_unique` UNIQUE(`displayNumber`)
);
--> statement-breakpoint
CREATE TABLE `inventory_movements` (
	`id` bigint AUTO_INCREMENT NOT NULL,
	`externalId` varchar(64) NOT NULL,
	`productId` int NOT NULL,
	`movementType` enum('purchase','sale','maintenance','customer_return','supplier_return','damage','adjustment','transfer','sample','project_withdrawal') NOT NULL,
	`quantityDelta` decimal(12,3) NOT NULL,
	`unitCostUsd` decimal(16,2) NOT NULL DEFAULT '0',
	`unitCostSyp` decimal(18,2) NOT NULL DEFAULT '0',
	`referenceType` varchar(80),
	`referenceExternalId` varchar(64),
	`note` text,
	`createdByUserId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `inventory_movements_id` PRIMARY KEY(`id`),
	CONSTRAINT `inventory_movements_external_id_unique` UNIQUE(`externalId`)
);
--> statement-breakpoint
CREATE TABLE `invoice_items` (
	`id` int AUTO_INCREMENT NOT NULL,
	`invoiceId` int NOT NULL,
	`productId` int,
	`description` varchar(300) NOT NULL,
	`quantity` decimal(12,3) NOT NULL DEFAULT '1',
	`costUsd` decimal(16,2) NOT NULL DEFAULT '0',
	`costSyp` decimal(18,2) NOT NULL DEFAULT '0',
	`unitPriceUsd` decimal(16,2) NOT NULL DEFAULT '0',
	`unitPriceSyp` decimal(18,2) NOT NULL DEFAULT '0',
	`discountUsd` decimal(16,2) NOT NULL DEFAULT '0',
	`discountSyp` decimal(18,2) NOT NULL DEFAULT '0',
	CONSTRAINT `invoice_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `invoices` (
	`id` int AUTO_INCREMENT NOT NULL,
	`externalId` varchar(64) NOT NULL,
	`displayNumber` varchar(100) NOT NULL,
	`customerId` int NOT NULL,
	`deviceId` int,
	`maintenanceJobId` int,
	`industrialProjectId` int,
	`invoiceKind` enum('sale','maintenance','project','credit_note') NOT NULL,
	`invoiceStatus` enum('draft','approved','cancelled','credited') NOT NULL DEFAULT 'draft',
	`exchangeRateSnapshot` decimal(18,4),
	`subtotalUsd` decimal(16,2) NOT NULL DEFAULT '0',
	`subtotalSyp` decimal(18,2) NOT NULL DEFAULT '0',
	`discountUsd` decimal(16,2) NOT NULL DEFAULT '0',
	`discountSyp` decimal(18,2) NOT NULL DEFAULT '0',
	`totalUsd` decimal(16,2) NOT NULL DEFAULT '0',
	`totalSyp` decimal(18,2) NOT NULL DEFAULT '0',
	`paidUsd` decimal(16,2) NOT NULL DEFAULT '0',
	`paidSyp` decimal(18,2) NOT NULL DEFAULT '0',
	`invoicePrintSize` enum('A5','A4','80mm','58mm','custom') NOT NULL DEFAULT 'A5',
	`pdfFileId` int,
	`voidReason` text,
	`approvedAt` timestamp,
	`approvedByUserId` int,
	`createdByUserId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `invoices_id` PRIMARY KEY(`id`),
	CONSTRAINT `invoices_external_id_unique` UNIQUE(`externalId`),
	CONSTRAINT `invoices_display_number_unique` UNIQUE(`displayNumber`)
);
--> statement-breakpoint
CREATE TABLE `maintenance_items` (
	`id` int AUTO_INCREMENT NOT NULL,
	`maintenanceJobId` int NOT NULL,
	`productId` int,
	`description` varchar(300) NOT NULL,
	`quantity` decimal(12,3) NOT NULL DEFAULT '1',
	`unitPriceUsd` decimal(16,2) NOT NULL DEFAULT '0',
	`unitPriceSyp` decimal(18,2) NOT NULL DEFAULT '0',
	`replacementMonths` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `maintenance_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `maintenance_jobs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`externalId` varchar(64) NOT NULL,
	`customerId` int NOT NULL,
	`deviceId` int,
	`locationId` int,
	`appointmentId` int,
	`technicianUserId` int,
	`servicePlace` enum('shop','home','unspecified') NOT NULL DEFAULT 'unspecified',
	`maintenanceStatus` enum('draft','in_progress','approved','postponed','cancelled') NOT NULL DEFAULT 'draft',
	`reason` text,
	`tdsBefore` decimal(10,2),
	`tdsAfter` decimal(10,2),
	`pressureBefore` decimal(10,2),
	`pressureAfter` decimal(10,2),
	`laborUsd` decimal(16,2) NOT NULL DEFAULT '0',
	`laborSyp` decimal(18,2) NOT NULL DEFAULT '0',
	`discountUsd` decimal(16,2) NOT NULL DEFAULT '0',
	`discountSyp` decimal(18,2) NOT NULL DEFAULT '0',
	`notesBefore` text,
	`notesAfter` text,
	`approvedAt` timestamp,
	`approvedByUserId` int,
	`syncState` enum('synced','pending','conflict','failed') NOT NULL DEFAULT 'synced',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `maintenance_jobs_id` PRIMARY KEY(`id`),
	CONSTRAINT `maintenance_jobs_external_id_unique` UNIQUE(`externalId`)
);
--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`externalId` varchar(64) NOT NULL,
	`eventType` varchar(100) NOT NULL,
	`recipientUserId` int,
	`customerId` int,
	`notificationChannel` enum('telegram','whatsapp_manual','web') NOT NULL,
	`body` text NOT NULL,
	`scheduledAt` timestamp,
	`notificationStatus` enum('pending','sent','failed','skipped') NOT NULL DEFAULT 'pending',
	`attempts` int NOT NULL DEFAULT 0,
	`lastError` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`sentAt` timestamp,
	CONSTRAINT `notifications_id` PRIMARY KEY(`id`),
	CONSTRAINT `notifications_external_id_unique` UNIQUE(`externalId`)
);
--> statement-breakpoint
CREATE TABLE `payments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`externalId` varchar(64) NOT NULL,
	`invoiceId` int,
	`customerId` int NOT NULL,
	`currencyCode` enum('USD','SYP') NOT NULL,
	`amount` decimal(18,2) NOT NULL,
	`paymentMethod` enum('cash','transfer','custom') NOT NULL DEFAULT 'cash',
	`exchangeRateSnapshot` decimal(18,4),
	`paymentStatus` enum('approved','reversed') NOT NULL DEFAULT 'approved',
	`reversalOfPaymentId` int,
	`reason` text,
	`createdByUserId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `payments_id` PRIMARY KEY(`id`),
	CONSTRAINT `payments_external_id_unique` UNIQUE(`externalId`)
);
--> statement-breakpoint
CREATE TABLE `product_categories` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(140) NOT NULL,
	`parentId` int,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `product_categories_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `products` (
	`id` int AUTO_INCREMENT NOT NULL,
	`externalId` varchar(64) NOT NULL,
	`name` varchar(220) NOT NULL,
	`technicalName` varchar(220),
	`categoryId` int,
	`barcode` varchar(160),
	`qrCode` varchar(160),
	`unit` varchar(32) NOT NULL DEFAULT 'قطعة',
	`reorderLevel` decimal(12,3) NOT NULL DEFAULT '0',
	`storageLocation` varchar(120),
	`pricingMethod` enum('usd_only','syp_only','independent','automatic') NOT NULL DEFAULT 'usd_only',
	`purchaseCostUsd` decimal(16,2) NOT NULL DEFAULT '0',
	`purchaseCostSyp` decimal(18,2) NOT NULL DEFAULT '0',
	`salePriceUsd` decimal(16,2) NOT NULL DEFAULT '0',
	`salePriceSyp` decimal(18,2) NOT NULL DEFAULT '0',
	`replacementMonths` int,
	`isStockTracked` boolean NOT NULL DEFAULT true,
	`allowNegativeStock` boolean NOT NULL DEFAULT false,
	`productStatus` enum('active','inactive','unavailable','needs_review') NOT NULL DEFAULT 'active',
	`imageKey` varchar(512),
	`createdByUserId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `products_id` PRIMARY KEY(`id`),
	CONSTRAINT `products_external_id_unique` UNIQUE(`externalId`)
);
--> statement-breakpoint
CREATE TABLE `purchase_order_items` (
	`id` int AUTO_INCREMENT NOT NULL,
	`purchaseOrderId` int NOT NULL,
	`productId` int NOT NULL,
	`quantityOrdered` decimal(12,3) NOT NULL,
	`quantityReceived` decimal(12,3) NOT NULL DEFAULT '0',
	`unitCostUsd` decimal(16,2) NOT NULL DEFAULT '0',
	`unitCostSyp` decimal(18,2) NOT NULL DEFAULT '0',
	CONSTRAINT `purchase_order_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `purchase_orders` (
	`id` int AUTO_INCREMENT NOT NULL,
	`externalId` varchar(64) NOT NULL,
	`supplierId` int,
	`displayNumber` varchar(100) NOT NULL,
	`purchaseStatus` enum('draft','ordered','partial_received','received','cancelled') NOT NULL DEFAULT 'draft',
	`exchangeRateSnapshot` decimal(18,4),
	`totalUsd` decimal(16,2) NOT NULL DEFAULT '0',
	`totalSyp` decimal(18,2) NOT NULL DEFAULT '0',
	`paidUsd` decimal(16,2) NOT NULL DEFAULT '0',
	`paidSyp` decimal(18,2) NOT NULL DEFAULT '0',
	`receivedAt` timestamp,
	`createdByUserId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `purchase_orders_id` PRIMARY KEY(`id`),
	CONSTRAINT `purchase_orders_external_id_unique` UNIQUE(`externalId`),
	CONSTRAINT `purchase_orders_number_unique` UNIQUE(`displayNumber`)
);
--> statement-breakpoint
CREATE TABLE `suppliers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`externalId` varchar(64) NOT NULL,
	`name` varchar(200) NOT NULL,
	`phone` varchar(32),
	`address` text,
	`notes` text,
	`supplierStatus` enum('active','archived') NOT NULL DEFAULT 'active',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `suppliers_id` PRIMARY KEY(`id`),
	CONSTRAINT `suppliers_external_id_unique` UNIQUE(`externalId`)
);
--> statement-breakpoint
CREATE TABLE `sync_operations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`operationId` varchar(100) NOT NULL,
	`deviceId` varchar(100) NOT NULL,
	`entityType` varchar(80) NOT NULL,
	`entityExternalId` varchar(64) NOT NULL,
	`syncAction` enum('create','update','upload','approve','void') NOT NULL,
	`payload` longtext NOT NULL,
	`syncState` enum('synced','pending','conflict','failed') NOT NULL DEFAULT 'pending',
	`conflictData` json,
	`attempts` int NOT NULL DEFAULT 0,
	`appliedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `sync_operations_id` PRIMARY KEY(`id`),
	CONSTRAINT `sync_operations_operation_id_unique` UNIQUE(`operationId`)
);
--> statement-breakpoint
CREATE TABLE `telegram_conversations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`telegramChatId` varchar(32) NOT NULL,
	`state` varchar(120) NOT NULL DEFAULT 'idle',
	`context` json,
	`draftEntityType` varchar(80),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `telegram_conversations_id` PRIMARY KEY(`id`),
	CONSTRAINT `telegram_conversations_chat_unique` UNIQUE(`telegramChatId`)
);
--> statement-breakpoint
CREATE TABLE `telegram_links` (
	`id` int AUTO_INCREMENT NOT NULL,
	`telegramUserId` varchar(32) NOT NULL,
	`telegramChatId` varchar(32) NOT NULL,
	`userId` int,
	`customerId` int,
	`telegramLinkType` enum('owner','employee','customer') NOT NULL,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `telegram_links_id` PRIMARY KEY(`id`),
	CONSTRAINT `telegram_links_user_unique` UNIQUE(`telegramUserId`,`telegramLinkType`)
);
--> statement-breakpoint
CREATE TABLE `user_role_assignments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`roleId` int NOT NULL,
	`assignedByUserId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `user_role_assignments_id` PRIMARY KEY(`id`),
	CONSTRAINT `user_role_assignments_unique` UNIQUE(`userId`,`roleId`)
);
--> statement-breakpoint
ALTER TABLE `app_settings` ADD CONSTRAINT `app_settings_updatedByUserId_users_id_fk` FOREIGN KEY (`updatedByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_customerId_customers_id_fk` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_deviceId_devices_id_fk` FOREIGN KEY (`deviceId`) REFERENCES `devices`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_locationId_customer_locations_id_fk` FOREIGN KEY (`locationId`) REFERENCES `customer_locations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_assignedUserId_users_id_fk` FOREIGN KEY (`assignedUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_createdByUserId_users_id_fk` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_actorUserId_users_id_fk` FOREIGN KEY (`actorUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `backup_runs` ADD CONSTRAINT `backup_runs_createdByUserId_users_id_fk` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cash_movements` ADD CONSTRAINT `cash_movements_createdByUserId_users_id_fk` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `customer_locations` ADD CONSTRAINT `customer_locations_customerId_customers_id_fk` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `customer_locations` ADD CONSTRAINT `customer_locations_createdByUserId_users_id_fk` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `customer_portal_sessions` ADD CONSTRAINT `customer_portal_sessions_customerId_customers_id_fk` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `customers` ADD CONSTRAINT `customers_createdByUserId_users_id_fk` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `device_components` ADD CONSTRAINT `device_components_deviceId_devices_id_fk` FOREIGN KEY (`deviceId`) REFERENCES `devices`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `device_components` ADD CONSTRAINT `device_components_productId_products_id_fk` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `devices` ADD CONSTRAINT `devices_customerId_customers_id_fk` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `devices` ADD CONSTRAINT `devices_locationId_customer_locations_id_fk` FOREIGN KEY (`locationId`) REFERENCES `customer_locations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `devices` ADD CONSTRAINT `devices_createdByUserId_users_id_fk` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `expenses` ADD CONSTRAINT `expenses_createdByUserId_users_id_fk` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `files` ADD CONSTRAINT `files_uploadedByUserId_users_id_fk` FOREIGN KEY (`uploadedByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `industrial_project_items` ADD CONSTRAINT `industrial_project_items_projectId_industrial_projects_id_fk` FOREIGN KEY (`projectId`) REFERENCES `industrial_projects`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `industrial_project_items` ADD CONSTRAINT `industrial_project_items_productId_products_id_fk` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `industrial_projects` ADD CONSTRAINT `industrial_projects_customerId_customers_id_fk` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `industrial_projects` ADD CONSTRAINT `industrial_projects_locationId_customer_locations_id_fk` FOREIGN KEY (`locationId`) REFERENCES `customer_locations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `industrial_projects` ADD CONSTRAINT `industrial_projects_createdByUserId_users_id_fk` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `inventory_movements` ADD CONSTRAINT `inventory_movements_productId_products_id_fk` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `inventory_movements` ADD CONSTRAINT `inventory_movements_createdByUserId_users_id_fk` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invoice_items` ADD CONSTRAINT `invoice_items_invoiceId_invoices_id_fk` FOREIGN KEY (`invoiceId`) REFERENCES `invoices`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invoice_items` ADD CONSTRAINT `invoice_items_productId_products_id_fk` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_customerId_customers_id_fk` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_deviceId_devices_id_fk` FOREIGN KEY (`deviceId`) REFERENCES `devices`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_maintenanceJobId_maintenance_jobs_id_fk` FOREIGN KEY (`maintenanceJobId`) REFERENCES `maintenance_jobs`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_pdfFileId_files_id_fk` FOREIGN KEY (`pdfFileId`) REFERENCES `files`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_approvedByUserId_users_id_fk` FOREIGN KEY (`approvedByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_createdByUserId_users_id_fk` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `maintenance_items` ADD CONSTRAINT `maintenance_items_maintenanceJobId_maintenance_jobs_id_fk` FOREIGN KEY (`maintenanceJobId`) REFERENCES `maintenance_jobs`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `maintenance_items` ADD CONSTRAINT `maintenance_items_productId_products_id_fk` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `maintenance_jobs` ADD CONSTRAINT `maintenance_jobs_customerId_customers_id_fk` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `maintenance_jobs` ADD CONSTRAINT `maintenance_jobs_deviceId_devices_id_fk` FOREIGN KEY (`deviceId`) REFERENCES `devices`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `maintenance_jobs` ADD CONSTRAINT `maintenance_jobs_locationId_customer_locations_id_fk` FOREIGN KEY (`locationId`) REFERENCES `customer_locations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `maintenance_jobs` ADD CONSTRAINT `maintenance_jobs_appointmentId_appointments_id_fk` FOREIGN KEY (`appointmentId`) REFERENCES `appointments`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `maintenance_jobs` ADD CONSTRAINT `maintenance_jobs_technicianUserId_users_id_fk` FOREIGN KEY (`technicianUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `maintenance_jobs` ADD CONSTRAINT `maintenance_jobs_approvedByUserId_users_id_fk` FOREIGN KEY (`approvedByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_recipientUserId_users_id_fk` FOREIGN KEY (`recipientUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_customerId_customers_id_fk` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `payments` ADD CONSTRAINT `payments_invoiceId_invoices_id_fk` FOREIGN KEY (`invoiceId`) REFERENCES `invoices`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `payments` ADD CONSTRAINT `payments_customerId_customers_id_fk` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `payments` ADD CONSTRAINT `payments_createdByUserId_users_id_fk` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `products` ADD CONSTRAINT `products_categoryId_product_categories_id_fk` FOREIGN KEY (`categoryId`) REFERENCES `product_categories`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `products` ADD CONSTRAINT `products_createdByUserId_users_id_fk` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `purchase_order_items` ADD CONSTRAINT `purchase_order_items_purchaseOrderId_purchase_orders_id_fk` FOREIGN KEY (`purchaseOrderId`) REFERENCES `purchase_orders`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `purchase_order_items` ADD CONSTRAINT `purchase_order_items_productId_products_id_fk` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_supplierId_suppliers_id_fk` FOREIGN KEY (`supplierId`) REFERENCES `suppliers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_createdByUserId_users_id_fk` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `telegram_links` ADD CONSTRAINT `telegram_links_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `telegram_links` ADD CONSTRAINT `telegram_links_customerId_customers_id_fk` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `user_role_assignments` ADD CONSTRAINT `user_role_assignments_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `user_role_assignments` ADD CONSTRAINT `user_role_assignments_roleId_business_roles_id_fk` FOREIGN KEY (`roleId`) REFERENCES `business_roles`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `user_role_assignments` ADD CONSTRAINT `user_role_assignments_assignedByUserId_users_id_fk` FOREIGN KEY (`assignedByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `appointments_schedule_index` ON `appointments` (`scheduledAt`,`appointmentStatus`);--> statement-breakpoint
CREATE INDEX `audit_entity_index` ON `audit_logs` (`entityType`,`entityExternalId`);--> statement-breakpoint
CREATE INDEX `audit_actor_index` ON `audit_logs` (`actorUserId`);--> statement-breakpoint
CREATE INDEX `customer_locations_customer_index` ON `customer_locations` (`customerId`);--> statement-breakpoint
CREATE INDEX `customer_portal_sessions_customer_index` ON `customer_portal_sessions` (`customerId`);--> statement-breakpoint
CREATE INDEX `customers_phone_index` ON `customers` (`phoneNormalized`);--> statement-breakpoint
CREATE INDEX `customers_name_index` ON `customers` (`name`);--> statement-breakpoint
CREATE INDEX `device_components_due_index` ON `device_components` (`nextReplacementAt`);--> statement-breakpoint
CREATE INDEX `devices_customer_index` ON `devices` (`customerId`);--> statement-breakpoint
CREATE INDEX `files_entity_index` ON `files` (`entityType`,`entityExternalId`);--> statement-breakpoint
CREATE INDEX `inventory_movements_product_index` ON `inventory_movements` (`productId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `invoices_customer_index` ON `invoices` (`customerId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `maintenance_jobs_status_index` ON `maintenance_jobs` (`maintenanceStatus`);--> statement-breakpoint
CREATE INDEX `notifications_status_index` ON `notifications` (`notificationStatus`,`scheduledAt`);--> statement-breakpoint
CREATE INDEX `payments_invoice_index` ON `payments` (`invoiceId`);--> statement-breakpoint
CREATE INDEX `products_name_index` ON `products` (`name`);--> statement-breakpoint
CREATE INDEX `sync_operations_entity_index` ON `sync_operations` (`entityType`,`entityExternalId`);