CREATE TABLE `purchase_goods_receipt_draft_selections` (
    `doc_entry` INTEGER NOT NULL,
    `revision` INTEGER NOT NULL,
    `items` JSON NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,
    PRIMARY KEY (`doc_entry`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
