CREATE TABLE `exchange_rate_history` (
	`id` int AUTO_INCREMENT NOT NULL,
	`externalId` varchar(64) NOT NULL,
	`usdToSyp` decimal(18,4) NOT NULL,
	`roundingSyp` int NOT NULL DEFAULT 0,
	`note` text,
	`createdByUserId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `exchange_rate_history_id` PRIMARY KEY(`id`),
	CONSTRAINT `exchange_rate_history_external_id_unique` UNIQUE(`externalId`)
);
--> statement-breakpoint
ALTER TABLE `exchange_rate_history` ADD CONSTRAINT `exchange_rate_history_createdByUserId_users_id_fk` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `exchange_rate_history_created_index` ON `exchange_rate_history` (`createdAt`);