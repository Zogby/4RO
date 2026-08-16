ALTER TABLE `sync_operations` ADD `actorUserId` int;--> statement-breakpoint
ALTER TABLE `sync_operations` ADD CONSTRAINT `sync_operations_actorUserId_users_id_fk` FOREIGN KEY (`actorUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `sync_operations_actor_device_index` ON `sync_operations` (`actorUserId`,`deviceId`);