ALTER TABLE `production_order_semi_finished_product_summaries`
    ADD COLUMN `input_production_order_id` INTEGER NULL,
    ADD INDEX `po_semi_finished_summary_input_order_idx` (`input_production_order_id`),
    ADD CONSTRAINT `po_semi_finished_summary_input_order_fkey`
        FOREIGN KEY (`input_production_order_id`) REFERENCES `production_orders`(`id`)
        ON DELETE SET NULL ON UPDATE CASCADE;
