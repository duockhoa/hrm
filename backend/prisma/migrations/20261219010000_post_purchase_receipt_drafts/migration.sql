ALTER TABLE `purchase_goods_receipt_draft_selections`
  ADD COLUMN `sap_state` VARCHAR(16) NULL,
  ADD COLUMN `sap_reference` VARCHAR(11) NULL,
  ADD COLUMN `sap_snapshot` JSON NULL,
  ADD COLUMN `sap_user` VARCHAR(128) NULL,
  ADD COLUMN `posted_by` INTEGER NULL,
  ADD COLUMN `posted_at` DATETIME(3) NULL,
  ADD COLUMN `sap_doc_entry` INTEGER NULL,
  ADD COLUMN `sap_doc_num` INTEGER NULL,
  ADD UNIQUE INDEX `purchase_goods_receipt_draft_selections_sap_reference_key` (`sap_reference`),
  ADD UNIQUE INDEX `purchase_goods_receipt_draft_selections_sap_doc_entry_key` (`sap_doc_entry`);

INSERT INTO `permissions` (`name`, `description`, `created_at`, `updated_at`)
VALUES ('purchase-goods-receipts.post-sap', 'Ghi nhận phiếu nhập kho hàng mua trên SAP', NOW(3), NOW(3))
ON DUPLICATE KEY UPDATE `description` = VALUES(`description`), `updated_at` = VALUES(`updated_at`);
