import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsObject,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class PurchaseGoodsReceiptSelectionItemDto {
  @IsInt()
  @Min(1)
  @Max(2147483647)
  receiptId: number;

  @IsInt()
  @Min(0)
  @Max(2147483647)
  lineNumber: number;
}

export class SavePurchaseGoodsReceiptDraftSelectionDto {
  @IsInt()
  @Min(0)
  @Max(2147483646)
  revision: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2147483647)
  targetLineNumber?: number;

  @IsArray()
  @ArrayMaxSize(500)
  @IsObject({ each: true })
  @ArrayUnique(
    (item?: PurchaseGoodsReceiptSelectionItemDto) =>
      `${item?.lineNumber}:${item?.receiptId}`,
  )
  @ValidateNested({ each: true })
  @Type(() => PurchaseGoodsReceiptSelectionItemDto)
  items: PurchaseGoodsReceiptSelectionItemDto[];
}
