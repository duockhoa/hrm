-- Thêm thông tin hiển thị cho portal "DK Quản Lý Tập Trung".
ALTER TABLE `applications`
    ADD COLUMN `url` VARCHAR(500) NULL,
    ADD COLUMN `icon` VARCHAR(50) NULL,
    ADD COLUMN `color` VARCHAR(30) NULL,
    ADD COLUMN `requires_access` BOOLEAN NOT NULL DEFAULT true;

-- Đảm bảo 7 app hiện có tồn tại. Không ghi đè name/default_order/url đã chỉnh.
-- URL của app ngoài phụ thuộc từng môi trường nên được nhập qua trang quản trị.
INSERT INTO `applications`
  (`key`, `name`, `description`, `url`, `icon`, `color`, `requires_access`, `default_order`, `is_active`, `created_at`, `updated_at`)
VALUES
  ('request',   'DK REQUEST',        NULL, NULL,                               'Clock3',         'sky',    FALSE, 10, TRUE, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
  ('hsl',       'HSL ONLINE',        NULL, NULL,                               'ClipboardCheck', 'green',  TRUE,  20, TRUE, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
  ('wms',       'KHO DƯỢC KHOA',     NULL, NULL,                               'Building2',      'orange', TRUE,  30, TRUE, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
  ('hrm',       'DK HRM',            NULL, '/home',                            'UserCog',        'blue',   TRUE,  40, TRUE, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
  ('equipment', 'QUẢN LÝ THIẾT BỊ',  NULL, NULL,                               'Wrench',         'purple', TRUE,  50, TRUE, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
  ('scb',       'SCB',               NULL, NULL,                               'Package',        'red',    TRUE,  60, TRUE, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
  ('chamcong',  'CHẤM CÔNG',         NULL, 'https://chamcong.dkpharma.io.vn/', 'CalendarClock',  'teal',   TRUE,  70, TRUE, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3))
ON DUPLICATE KEY UPDATE
  `icon` = COALESCE(`icon`, VALUES(`icon`)),
  `color` = COALESCE(`color`, VALUES(`color`)),
  `url` = COALESCE(`url`, VALUES(`url`)),
  `requires_access` = VALUES(`requires_access`);
