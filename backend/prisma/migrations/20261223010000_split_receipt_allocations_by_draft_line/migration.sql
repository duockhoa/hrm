ALTER TABLE `purchase_goods_receipt_draft_allocations`
    DROP PRIMARY KEY,
    ADD PRIMARY KEY (`doc_entry`, `receipt_id`, `line_number`);
