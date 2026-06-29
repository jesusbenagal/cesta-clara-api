import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, IsUUID, Min } from 'class-validator';

export class AddShoppingListItemDto {
  @ApiProperty({
    example: 'ec4a810c-b6e0-4071-ac6a-103ee81da26c',
  })
  @IsUUID()
  productId!: string;

  @ApiPropertyOptional({
    example: 2,
    default: 1,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  quantity?: number = 1;

  @ApiPropertyOptional({
    example: 'Comprar si está en oferta',
  })
  @IsOptional()
  @IsString()
  notes?: string;
}
