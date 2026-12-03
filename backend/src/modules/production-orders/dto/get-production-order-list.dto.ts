import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.normalize('NFC').trim() : value;

export class GetProductionOrderListDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  lot_number?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(191)
  item_name?: string;
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(191)
  item_code?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(191)
  status?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(191)
  production_order_code?: string;

  @IsOptional()
  @IsIn(['planned', 'released', 'closed'])
  status_group?: 'planned' | 'released' | 'closed';

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  from_date?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  to_date?: string;

  @IsOptional()
  @IsIn(['creation_date', 'start_date', 'date_manufacture'])
  date_field?: 'creation_date' | 'start_date' | 'date_manufacture';

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  start_from_date?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  start_to_date?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  manufacture_from_date?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  manufacture_to_date?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(300)
  limit?: number;
}
