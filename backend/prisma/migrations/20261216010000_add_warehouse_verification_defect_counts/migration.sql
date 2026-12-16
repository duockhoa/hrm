ALTER TABLE `warehouse_verification_record_details`
    ADD COLUMN `defect_quantity` DECIMAL(12, 3) NULL,
    ADD COLUMN `unit` VARCHAR(191) NULL,
    ADD CONSTRAINT `verification_record_details_defect_quantity_chk`
        CHECK (`defect_quantity` BETWEEN 0 AND `verified_quantity`);
