ALTER TABLE `production_order_deviations`
  ADD COLUMN `is_private` BOOLEAN NOT NULL DEFAULT FALSE;

INSERT INTO `permissions` (`name`, `description`, `updated_at`)
VALUES ('production-order-deviations.read-private', 'Xem sai lệch riêng tư của người khác', CURRENT_TIMESTAMP(3))
ON DUPLICATE KEY UPDATE `description` = 'Xem sai lệch riêng tư của người khác';
