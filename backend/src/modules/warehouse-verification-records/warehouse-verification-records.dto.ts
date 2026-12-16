import { PickType } from '@nestjs/swagger';
import { WarehouseVerificationDefectType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  RecordListQueryDto,
  trimQueryText,
} from 'src/common/dto/record-list-query.dto';
import {
  CreateVerificationDetailDto,
  InlineVerificationDetailDto,
} from './warehouse-verification-record-details.dto';

const MAX_ID = 2147483647;
export const parseVerificationId = ({ value }: { value: unknown }) =>
  typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
const subjectTypes = ['receipt', 'production_order'] as const;
export type VerificationSubjectType = (typeof subjectTypes)[number];

export class VerificationListQueryDto extends PickType(RecordListQueryDto, [
  'search',
  'page',
  'limit',
] as const) {}

export class VerificationRecordFiltersDto extends PickType(RecordListQueryDto, [
  'search',
  'page',
  'limit',
  'item_code',
  'from_date',
  'to_date',
] as const) {
  @IsOptional()
  @Transform(trimQueryText)
  @IsString()
  @MaxLength(100)
  record_code?: string;

  @IsOptional()
  @Transform(trimQueryText)
  @IsString()
  @MaxLength(191)
  item_name?: string;

  @IsOptional()
  @Transform(trimQueryText)
  @IsString()
  @MaxLength(100)
  lot_number?: string;

  @IsOptional()
  @Transform(trimQueryText)
  @IsString()
  @MaxLength(191)
  created_by?: string;

  @IsOptional()
  @IsEnum(WarehouseVerificationDefectType)
  defect_type?: WarehouseVerificationDefectType;

  @IsOptional()
  @IsIn(['signed', 'unsigned'])
  warehouse_approval_status?: 'signed' | 'unsigned';

  @IsOptional()
  @IsIn(['sent', 'not_sent'])
  email_status?: 'sent' | 'not_sent';
}

export class VerificationSubjectsQueryDto extends VerificationListQueryDto {
  @IsIn(subjectTypes)
  type!: VerificationSubjectType;
}

export class VerificationRecordIdDto {
  @Transform(parseVerificationId)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  id!: number;
}

export class VerificationDetailParamsDto extends VerificationRecordIdDto {
  @Transform(parseVerificationId)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  detailId!: number;
}

export class VerificationImageParamsDto extends VerificationDetailParamsDto {
  @Transform(parseVerificationId)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  imageId!: number;
}

export class CreateVerificationRecordDto {
  @Transform(trimQueryText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  location!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  warehouse_receipt_item_id?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  production_order_id?: number | null;

  @ValidateIf((_dto, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(MAX_ID, { each: true })
  participant_user_ids?: number[];

  @ValidateIf((_dto, value) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => CreateVerificationDetailDto)
  defect?: CreateVerificationDetailDto;

  @ValidateIf((_dto, value) => value !== undefined)
  @IsArray()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => InlineVerificationDetailDto)
  defects?: InlineVerificationDetailDto[];
}

export class UpdateVerificationRecordDto extends PickType(
  CreateVerificationRecordDto,
  ['location', 'participant_user_ids'] as const,
) {}
