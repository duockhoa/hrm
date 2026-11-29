import { PartialType } from '@nestjs/swagger';
import { Prisma, WarehouseVerificationDefectType } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { trimQueryText } from 'src/common/dto/record-list-query.dto';
import { MAX_RECEIPT_ATTACHMENT_FILES } from '../warehouse-receipt-items/receipt-attachment-files';

const quantityPattern = /^\d{1,9}(?:\.\d{1,3})?$/;
const ratePattern = /^(?:100(?:\.0{1,13})?|\d{1,2}(?:\.\d{1,13})?)$/;
const quantityText = ({ value }: { value: unknown }) =>
  typeof value === 'number' ? String(value) : trimQueryText({ value });
const rateText = ({ value }: { value: unknown }) =>
  typeof value === 'number' && Number.isFinite(value)
    ? new Prisma.Decimal(value).toFixed()
    : trimQueryText({ value });
const optionalText = ({ value }: { value: unknown }) => {
  const text = trimQueryText({ value });
  return text === '' ? null : text;
};

export class CreateVerificationDetailDto {
  @Transform(quantityText)
  @Matches(quantityPattern, {
    message:
      'Số lượng xác minh phải có tối đa 9 chữ số nguyên và 3 chữ số thập phân.',
  })
  verified_quantity!: string;

  @Transform(trimQueryText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  defect_description!: string;

  @Transform(rateText)
  @Matches(ratePattern, {
    message: 'Tỉ lệ lỗi phải từ 0 đến 100% và có tối đa 13 chữ số thập phân.',
  })
  defect_rate!: string;

  @IsEnum(WarehouseVerificationDefectType)
  defect_type!: WarehouseVerificationDefectType;

  @IsOptional()
  @Transform(optionalText)
  @IsString()
  @MaxLength(10000)
  proposed_action?: string | null;

  @IsOptional()
  @Transform(optionalText)
  @IsString()
  @MaxLength(10000)
  note?: string | null;
}

export class InlineVerificationDetailDto extends CreateVerificationDetailDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_RECEIPT_ATTACHMENT_FILES)
  image_count?: number;
}

export class UpdateVerificationDetailDto extends PartialType(
  CreateVerificationDetailDto,
  { skipNullProperties: false },
) {
  @IsOptional()
  @Matches(/^[1-9]\d{0,9}(?:,[1-9]\d{0,9})*$/)
  @MaxLength(10000)
  remove_image_ids?: string;
}
