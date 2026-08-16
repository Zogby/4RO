ALTER TABLE `files` ADD `customerId` int;--> statement-breakpoint
ALTER TABLE `files` ADD `deviceId` int;--> statement-breakpoint
ALTER TABLE `files` ADD `maintenanceJobId` int;--> statement-breakpoint
ALTER TABLE `files` ADD CONSTRAINT `files_customerId_customers_id_fk` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `files` ADD CONSTRAINT `files_deviceId_devices_id_fk` FOREIGN KEY (`deviceId`) REFERENCES `devices`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `files` ADD CONSTRAINT `files_maintenanceJobId_maintenance_jobs_id_fk` FOREIGN KEY (`maintenanceJobId`) REFERENCES `maintenance_jobs`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `files_maintenance_index` ON `files` (`maintenanceJobId`);--> statement-breakpoint
CREATE INDEX `files_device_index` ON `files` (`deviceId`);--> statement-breakpoint
CREATE INDEX `files_customer_index` ON `files` (`customerId`);