ALTER TABLE `warehouse_verification_records`
    ADD COLUMN `qa_approved_by_id` INTEGER NULL,
    ADD COLUMN `qa_approved_at` DATETIME(3) NULL,
    ADD INDEX `verification_records_qa_approver_idx` (`qa_approved_by_id`),
    ADD CONSTRAINT `verification_records_qa_approver_fkey`
        FOREIGN KEY (`qa_approved_by_id`) REFERENCES `users`(`id`)
        ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO `permissions` (`name`, `description`, `created_at`, `updated_at`)
VALUES ('warehouse-verification-records.approve-qa', 'ĐBCL duyệt biên bản xác minh', NOW(3), NOW(3))
ON DUPLICATE KEY UPDATE
    `description` = VALUES(`description`),
    `updated_at` = VALUES(`updated_at`);

INSERT INTO `role_permissions` (`role_id`, `permission_id`, `created_at`, `updated_at`)
SELECT r.`id`, p.`id`, NOW(3), NOW(3)
FROM `roles` AS r
JOIN `permissions` AS p ON p.`name` = 'warehouse-verification-records.approve-qa'
LEFT JOIN `role_permissions` AS rp
    ON rp.`role_id` = r.`id` AND rp.`permission_id` = p.`id`
WHERE r.`name` = 'dbcl'
  AND r.`deleted_at` IS NULL
  AND rp.`id` IS NULL;
