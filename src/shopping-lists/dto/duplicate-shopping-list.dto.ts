import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';

export class DuplicateShoppingListDto {
  @ApiPropertyOptional({
    example: 'Compra semanal nueva',
    description: 'Nombre opcional para la nueva lista.',
  })
  @IsOptional()
  @IsString()
  @Length(1, 255)
  name?: string;

  @ApiPropertyOptional({
    example: true,
    default: true,
    description: 'Si es true, los items copiados se crean como no marcados.',
  })
  @IsOptional()
  @IsBoolean()
  resetChecked?: boolean = true;
}
