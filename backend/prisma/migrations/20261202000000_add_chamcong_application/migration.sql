INSERT INTO `applications` (
  `key`,
  `name`,
  `description`,
  `default_order`,
  `is_active`,
  `created_at`,
  `updated_at`
)
VALUES (
  'chamcong',
  'Chấm công',
  'Ứng dụng chấm công của Dược Khoa.',
  60,
  TRUE,
  CURRENT_TIMESTAMP(3),
  CURRENT_TIMESTAMP(3)
)
ON DUPLICATE KEY UPDATE
  `key` = VALUES(`key`);
