-- Add the replacement index before dropping the index used by the receipt foreign key.
ALTER TABLE `warehouse_receipt_item_sampling_request_drafts`
    ADD UNIQUE INDEX `receipt_sampling_drafts_receipt_creator_key` (`warehouse_receipt_item_id`, `created_by_id`);

ALTER TABLE `warehouse_receipt_item_sampling_request_drafts`
    DROP INDEX `receipt_sampling_request_drafts_receipt_key`;
