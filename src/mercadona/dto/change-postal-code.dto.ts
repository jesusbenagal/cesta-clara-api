import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';

export class ChangePostalCodeDto {
  @ApiProperty({
    example: '28001',
    description: 'Código postal usado para resolver almacén/precios.',
  })
  @IsString()
  @Length(5, 10)
  @Matches(/^\d+$/)
  postalCode!: string;
}
