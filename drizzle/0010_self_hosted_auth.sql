-- Add passwordHash column for self-hosted email+password auth.
-- The existing `email` column on `users` is reused; we just add a unique index
-- so it can serve as a login identifier. openId stays for backward-compat with
-- any pre-existing rows, but new self-hosted users get openId = `local:<email>`.
ALTER TABLE `users` ADD `passwordHash` varchar(255);--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);
