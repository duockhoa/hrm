import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

export class ExportWarehouseVerificationRecordsQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  page = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit = 500;
}
