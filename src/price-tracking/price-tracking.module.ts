import { Module } from '@nestjs/common';

import { PriceTrackingController } from './price-tracking.controller';
import { PriceTrackingService } from './price-tracking.service';

@Module({
  controllers: [PriceTrackingController],
  providers: [PriceTrackingService],
  exports: [PriceTrackingService],
})
export class PriceTrackingModule {}
