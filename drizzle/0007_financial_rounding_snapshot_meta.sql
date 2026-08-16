ALTER TABLE `expenses` ADD `exchangeRateSnapshot` decimal(18,4);--> statement-breakpoint
ALTER TABLE `expenses` ADD `roundingSypSnapshot` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `invoices` ADD `roundingSypSnapshot` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `payments` ADD `roundingSypSnapshot` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `purchase_orders` ADD `roundingSypSnapshot` int DEFAULT 0 NOT NULL;