import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';

import { ListProductsQueryDto } from './dto/list-products-query.dto';
import { PriceHistoryQueryDto } from './dto/price-history-query.dto';
import { ProductsService } from './products.service';

@ApiTags('products')
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  @ApiOperation({
    summary: 'Buscar productos sincronizados',
  })
  findAll(@Query() query: ListProductsQueryDto) {
    return this.productsService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Obtener detalle de producto sincronizado',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID interno del producto.',
  })
  findOne(@Param('id') id: string) {
    return this.productsService.findOne(id);
  }

  @Get(':id/price-history')
  @ApiOperation({
    summary: 'Obtener histórico de precio de un producto',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID interno del producto.',
  })
  getPriceHistory(
    @Param('id') id: string,
    @Query() query: PriceHistoryQueryDto,
  ) {
    return this.productsService.getPriceHistory(id, query);
  }

  @Get(':id/price-summary')
  @ApiOperation({
    summary: 'Obtener resumen de evolución de precio',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID interno del producto.',
  })
  getPriceSummary(@Param('id') id: string) {
    return this.productsService.getPriceSummary(id);
  }
}
