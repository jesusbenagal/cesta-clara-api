import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length, Matches } from 'class-validator';

export class CreateShoppingListDto {
  @ApiProperty({
    example: 'Compra semanal',
  })
  @IsString()
  @Length(1, 255)
  name!: string;

  @ApiPropertyOptional({
    example: 'Lista para Mercadona de esta semana',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    example: '28001',
  })
  @IsOptional()
  @IsString()
  @Length(5, 10)
  @Matches(/^\d+$/)
  postalCode?: string;
}
