import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
} from 'class-validator';

export class ListProductsQueryDto {
  @ApiPropertyOptional({
    example: 'leche',
    description: 'Texto para buscar por nombre, displayName o marca.',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    example: '28001',
    description: 'Código postal del catálogo.',
  })
  @IsOptional()
  @IsString()
  @Length(5, 10)
  @Matches(/^\d+$/)
  postalCode?: string;

  @ApiPropertyOptional({
    example: 1,
    default: 1,
  })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    example: 20,
    default: 20,
    maximum: 100,
  })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional({
    example: true,
    default: true,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined) {
      return true;
    }

    return value === 'true' || value === true;
  })
  activeOnly?: boolean = true;
}
