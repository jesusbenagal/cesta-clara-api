import { Module } from '@nestjs/common';

import { MercadonaModule } from '../mercadona/mercadona.module';
import { CatalogController } from './catalog.controller';
import { CatalogSyncService } from './catalog-sync.service';

@Module({
  imports: [MercadonaModule],
  controllers: [CatalogController],
  providers: [CatalogSyncService],
  exports: [CatalogSyncService],
})
export class CatalogModule {}
