CREATE TABLE `manufacturing_order_stages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`orderId` int NOT NULL,
	`position` int NOT NULL,
	`name` varchar(160) NOT NULL,
	`manufacturingStageStatus` enum('pending','in_progress','completed','skipped') NOT NULL DEFAULT 'pending',
	`startedAt` timestamp,
	`completedAt` timestamp,
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `manufacturing_order_stages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `manufacturing_orders` (
	`id` int AUTO_INCREMENT NOT NULL,
	`externalId` varchar(64) NOT NULL,
	`displayNumber` varchar(100) NOT NULL,
	`projectId` int NOT NULL,
	`manufacturingOrderStatus` enum('planned','in_progress','paused','completed','cancelled') NOT NULL DEFAULT 'planned',
	`plannedStartAt` timestamp,
	`startedAt` timestamp,
	`completedAt` timestamp,
	`notes` text,
	`createdByUserId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `manufacturing_orders_id` PRIMARY KEY(`id`),
	CONSTRAINT `manufacturing_orders_external_id_unique` UNIQUE(`externalId`),
	CONSTRAINT `manufacturing_orders_display_number_unique` UNIQUE(`displayNumber`)
);
--> statement-breakpoint
ALTER TABLE `manufacturing_order_stages` ADD CONSTRAINT `manufacturing_order_stages_orderId_manufacturing_orders_id_fk` FOREIGN KEY (`orderId`) REFERENCES `manufacturing_orders`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `manufacturing_orders` ADD CONSTRAINT `manufacturing_orders_projectId_industrial_projects_id_fk` FOREIGN KEY (`projectId`) REFERENCES `industrial_projects`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `manufacturing_orders` ADD CONSTRAINT `manufacturing_orders_createdByUserId_users_id_fk` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `manufacturing_order_stages_order_index` ON `manufacturing_order_stages` (`orderId`,`position`);--> statement-breakpoint
CREATE INDEX `manufacturing_orders_project_index` ON `manufacturing_orders` (`projectId`,`createdAt`);