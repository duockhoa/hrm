import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  APPLICATION_COLORS,
  APPLICATION_ICONS,
  APPLICATION_URL_PATTERN,
} from '../applications.visuals';

export class CreateApplicationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  key!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string | null;

  @IsOptional()
  @IsInt()
  default_order?: number;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Matches(APPLICATION_URL_PATTERN, {
    message: 'url must be an internal path or an http(s) URL',
  })
  url?: string | null;

  @IsOptional()
  @IsIn(APPLICATION_ICONS)
  icon?: string | null;

  @IsOptional()
  @IsIn(APPLICATION_COLORS)
  color?: string | null;

  @IsOptional()
  @IsBoolean()
  requires_access?: boolean;
}
