import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';

import { ChangePostalCodeDto } from './dto/change-postal-code.dto';
import { MercadonaClient } from './mercadona.client';
import { MercadonaMapper } from './mercadona.mapper';

@ApiTags('mercadona')
@Controller('mercadona')
export class MercadonaController {
  constructor(
    private readonly mercadonaClient: MercadonaClient,
    private readonly mercadonaMapper: MercadonaMapper,
  ) {}

  @Put('postal-code')
  @ApiOperation({
    summary: 'Cambiar código postal en Mercadona',
    description:
      'Resuelve el almacén asociado a un código postal. Endpoint externo no oficial.',
  })
  changePostalCode(@Body() dto: ChangePostalCodeDto) {
    return this.mercadonaClient.changePostalCode(dto.postalCode);
  }

  @Get('categories/mapped')
  @ApiOperation({
    summary: 'Obtener categorías de Mercadona normalizadas',
  })
  async getMappedCategories() {
    const response = await this.mercadonaClient.getCategories();

    return {
      categories: this.mercadonaMapper.mapCategoriesResponse(response),
    };
  }

  @Get('categories/:categoryId/mapped')
  @ApiOperation({
    summary: 'Obtener productos de una categoría normalizados',
  })
  @ApiParam({
    name: 'categoryId',
    example: '112',
  })
  async getMappedCategory(@Param('categoryId') categoryId: string) {
    const category = await this.mercadonaClient.getCategory(categoryId);

    return this.mercadonaMapper.mapCategoryWithProducts(category);
  }

  @Get('categories')
  @ApiOperation({
    summary: 'Obtener árbol de categorías de Mercadona',
  })
  getCategories() {
    return this.mercadonaClient.getCategories();
  }

  @Get('categories/:categoryId')
  @ApiOperation({
    summary: 'Obtener una categoría de Mercadona con sus productos',
  })
  @ApiParam({
    name: 'categoryId',
    example: '112',
  })
  getCategory(@Param('categoryId') categoryId: string) {
    return this.mercadonaClient.getCategory(categoryId);
  }

  @Get('products/:productId')
  @ApiOperation({
    summary: 'Obtener detalle de producto de Mercadona',
  })
  @ApiParam({
    name: 'productId',
    example: '10005',
  })
  getProduct(@Param('productId') productId: string) {
    return this.mercadonaClient.getProduct(productId);
  }
}
