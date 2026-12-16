ALTER TABLE `warehouse_verification_records`
    DROP FOREIGN KEY `verification_records_qa_approver_fkey`,
    DROP INDEX `verification_records_qa_approver_idx`,
    CHANGE COLUMN `qa_approved_by_id` `warehouse_approved_by_id` INTEGER NULL,
    CHANGE COLUMN `qa_approved_at` `warehouse_approved_at` DATETIME(3) NULL,
    ADD INDEX `verification_records_warehouse_approver_idx` (`warehouse_approved_by_id`),
    ADD CONSTRAINT `verification_records_warehouse_approver_fkey`
        FOREIGN KEY (`warehouse_approved_by_id`) REFERENCES `users`(`id`)
        ON DELETE RESTRICT ON UPDATE CASCADE;

UPDATE `permissions`
SET `name` = 'warehouse-verification-records.approve-warehouse',
    `description` = 'Phê duyệt của thủ kho hoặc TP KHKV',
    `updated_at` = NOW(3)
WHERE `name` = 'warehouse-verification-records.approve-qa';
