ALTER TABLE `warehouse_verification_records`
    ADD COLUMN `email_sent_by_id` INTEGER NULL,
    ADD INDEX `verification_records_email_sender_idx` (`email_sent_by_id`),
    ADD CONSTRAINT `verification_records_email_sender_fkey`
        FOREIGN KEY (`email_sent_by_id`) REFERENCES `users`(`id`)
        ON DELETE SET NULL ON UPDATE CASCADE;
