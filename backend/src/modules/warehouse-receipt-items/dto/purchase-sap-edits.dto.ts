import { Type, Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
  IsObject,
} from 'class-validator';
import { PURCHASE_WAREHOUSES } from '../purchase-warehouses';

class PurchaseLotDto {
  @IsInt()
  @Min(1)
  receiptId!: number;

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(999999999.999)
  quantity!: number;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Matches(/\S/)
  @MaxLength(100)
  lotNumber!: string;

  @ValidateIf((_, value) => value !== null)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  expiryDate!: string | null;
}

export class PurchaseLineDto {
  @IsInt()
  @Min(0)
  lineNumber!: number;

  @ValidateIf((_, value) => value !== undefined)
  @IsIn(PURCHASE_WAREHOUSES, { message: 'Mã kho nhập hàng không hợp lệ.' })
  warehouse?: string;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  @ArrayUnique((lot?: PurchaseLotDto) => lot?.receiptId)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => PurchaseLotDto)
  lots!: PurchaseLotDto[];

  @IsString()
  @MaxLength(4000)
  lotDescription!: string;

  @IsString()
  @MaxLength(4000)
  note!: string;

  @IsString()
  @MaxLength(4000)
  lotNote!: string;

  @IsString()
  @MaxLength(4000)
  productionDateNote!: string;
}

export class PurchasePreviewDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(256)
  etag?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  @ArrayUnique((line?: PurchaseLineDto) => line?.lineNumber)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => PurchaseLineDto)
  lines?: PurchaseLineDto[];
}
