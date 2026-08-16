CREATE TABLE `inventory_units` (
	`id` int AUTO_INCREMENT NOT NULL,
	`externalId` varchar(64) NOT NULL,
	`productId` int NOT NULL,
	`serialNumber` varchar(160) NOT NULL,
	`inventoryUnitStatus` enum('available','reserved','installed','returned','void') NOT NULL DEFAULT 'available',
	`receivedAt` timestamp NOT NULL DEFAULT (now()),
	`installedAt` timestamp,
	`createdByUserId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `inventory_units_id` PRIMARY KEY(`id`),
	CONSTRAINT `inventory_units_external_id_unique` UNIQUE(`externalId`),
	CONSTRAINT `inventory_units_product_serial_unique` UNIQUE(`productId`,`serialNumber`)
);
--> statement-breakpoint
ALTER TABLE `maintenance_items` ADD `inventoryUnitId` int;--> statement-breakpoint
ALTER TABLE `maintenance_jobs` ADD `displayNumber` varchar(100);--> statement-breakpoint
ALTER TABLE `maintenance_jobs` ADD CONSTRAINT `maintenance_jobs_display_number_unique` UNIQUE(`displayNumber`);--> statement-breakpoint
ALTER TABLE `inventory_units` ADD CONSTRAINT `inventory_units_productId_products_id_fk` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `inventory_units` ADD CONSTRAINT `inventory_units_createdByUserId_users_id_fk` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `inventory_units_search_index` ON `inventory_units` (`serialNumber`,`inventoryUnitStatus`);--> statement-breakpoint
ALTER TABLE `maintenance_items` ADD CONSTRAINT `maintenance_items_inventoryUnitId_inventory_units_id_fk` FOREIGN KEY (`inventoryUnitId`) REFERENCES `inventory_units`(`id`) ON DELETE no action ON UPDATE no action;