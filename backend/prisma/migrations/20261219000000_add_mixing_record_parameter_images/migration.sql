CREATE TABLE `production_order_mixing_record_parameter_images` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `parameter_id` INTEGER NOT NULL,
    `image_path` TEXT NOT NULL,
    `uploaded_by_id` INTEGER NULL,
    `uploaded_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`),
    INDEX `po_mixing_parameter_images_parameter_idx` (`parameter_id`, `id`),
    INDEX `po_mixing_parameter_images_uploader_idx` (`uploaded_by_id`),
    CONSTRAINT `po_mixing_parameter_images_parameter_fkey`
        FOREIGN KEY (`parameter_id`) REFERENCES `production_order_mixing_record_parameters`(`id`)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT `po_mixing_parameter_images_uploader_fkey`
        FOREIGN KEY (`uploaded_by_id`) REFERENCES `users`(`id`)
        ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
