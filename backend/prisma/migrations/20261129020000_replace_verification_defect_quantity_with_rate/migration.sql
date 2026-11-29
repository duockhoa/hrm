ALTER TABLE `warehouse_verification_record_details`
    ADD COLUMN `defect_rate` DECIMAL(16, 13) NULL;

-- Store a percentage. Widen the numerator's scale before dividing so MySQL
-- also computes enough fractional digits at its default division precision.
UPDATE `warehouse_verification_record_details`
SET `defect_rate` = CAST(`defect_quantity` * 100 AS DECIMAL(30, 16)) / `verified_quantity`;

-- Check that the old value is recoverable to three places before dropping it.
ALTER TABLE `warehouse_verification_record_details`
    MODIFY COLUMN `defect_rate` DECIMAL(16, 13) NOT NULL,
    ADD CONSTRAINT `verification_record_details_rate_roundtrip_chk`
        CHECK (ROUND(`verified_quantity` * `defect_rate` / 100, 3) = `defect_quantity`);

ALTER TABLE `warehouse_verification_record_details`
    DROP CONSTRAINT `verification_record_details_quantities_chk`,
    DROP CONSTRAINT `verification_record_details_rate_roundtrip_chk`,
    DROP COLUMN `defect_quantity`,
    ADD CONSTRAINT `verification_record_details_rate_chk`
        CHECK (`verified_quantity` > 0 AND `defect_rate` BETWEEN 0 AND 100);
