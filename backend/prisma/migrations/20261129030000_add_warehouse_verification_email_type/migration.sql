INSERT INTO `email_types` (`code`, `name`)
VALUES ('warehouse_verification_record', 'Biên bản xác minh')
ON DUPLICATE KEY UPDATE `code` = VALUES(`code`);
