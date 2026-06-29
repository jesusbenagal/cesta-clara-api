import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length, Matches } from 'class-validator';

export class SyncCatalogDto {
  @ApiPropertyOptional({
    example: '28001',
    description: 'Código postal para sincronizar catálogo y precios.',
  })
  @IsOptional()
  @IsString()
  @Length(5, 10)
  @Matches(/^\d+$/)
  postalCode?: string;
}
