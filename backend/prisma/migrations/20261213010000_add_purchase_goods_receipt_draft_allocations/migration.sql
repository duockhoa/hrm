CREATE TABLE `purchase_goods_receipt_draft_allocations` (
    `doc_entry` INTEGER NOT NULL,
    `receipt_id` INTEGER NOT NULL,
    `line_number` INTEGER NOT NULL,
    `quantity` DECIMAL(12, 3) NOT NULL,
    PRIMARY KEY (`doc_entry`, `receipt_id`),
    INDEX `purchase_receipt_allocation_item_idx` (`receipt_id`),
    CONSTRAINT `purchase_receipt_allocation_draft_fkey` FOREIGN KEY (`doc_entry`) REFERENCES `purchase_goods_receipt_draft_selections` (`doc_entry`) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT `purchase_receipt_allocation_item_fkey` FOREIGN KEY (`receipt_id`) REFERENCES `warehouse_receipt_items` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
