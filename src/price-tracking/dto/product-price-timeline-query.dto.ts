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

export class ProductPriceTimelineQueryDto {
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
    example: 365,
    default: 365,
    description: 'Número de días hacia atrás para consultar histórico.',
  })
  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === null || value === ''
      ? undefined
      : Number(value),
  )
  @IsInt()
  @Min(1)
  @Max(3650)
  days?: number = 365;
}
