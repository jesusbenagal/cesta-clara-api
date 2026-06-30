import { Controller, Get, Query, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { PriceChangesQueryDto } from './dto/price-changes-query.dto';
import { PriceTrackingService } from './price-tracking.service';
import { ProductPriceTimelineQueryDto } from './dto/product-price-timeline-query.dto';

@ApiTags('price-tracking')
@Controller('price-tracking')
export class PriceTrackingController {
  constructor(private readonly priceTrackingService: PriceTrackingService) {}

  @Get('changes')
  @ApiOperation({
    summary: 'Consultar productos con cambios de precio recientes',
  })
  findChanges(@Query() query: PriceChangesQueryDto) {
    return this.priceTrackingService.findChanges(query);
  }

  @Get('increases')
  @ApiOperation({
    summary: 'Consultar productos que han subido de precio',
  })
  findIncreases(@Query() query: PriceChangesQueryDto) {
    return this.priceTrackingService.findIncreases(query);
  }

  @Get('decreases')
  @ApiOperation({
    summary: 'Consultar productos que han bajado de precio',
  })
  findDecreases(@Query() query: PriceChangesQueryDto) {
    return this.priceTrackingService.findDecreases(query);
  }

  @Get('summary')
  @ApiOperation({
    summary: 'Resumen de cambios de precio recientes',
  })
  getSummary(@Query() query: PriceChangesQueryDto) {
    return this.priceTrackingService.getSummary(query);
  }

  @Get('products/:productId/timeline')
  @ApiOperation({
    summary: 'Consultar timeline de precio de un producto para gráficas',
  })
  getProductTimeline(
    @Param('productId') productId: string,
    @Query() query: ProductPriceTimelineQueryDto,
  ) {
    return this.priceTrackingService.getProductTimeline(productId, query);
  }
}
