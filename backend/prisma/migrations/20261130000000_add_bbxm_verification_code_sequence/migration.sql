-- Start a separate sequence for the BBXM prefix.
INSERT INTO `warehouse_verification_code_sequence` (`id`, `last_number`)
SELECT 2, COALESCE(MAX(CAST(SUBSTRING(`record_code`, 5) AS UNSIGNED)), 0)
FROM `warehouse_verification_records`
WHERE `record_code` REGEXP '^BBXM[0-9]{1,18}$'
ON DUPLICATE KEY UPDATE
    `last_number` = `warehouse_verification_code_sequence`.`last_number`;
