import { Module } from '@nestjs/common';

import { SyncApiKeyGuard } from '../common/guards/sync-api-key.guard';
import { MercadonaModule } from '../mercadona/mercadona.module';
import { CatalogController } from './catalog.controller';
import { CatalogSyncService } from './catalog-sync.service';

@Module({
  imports: [MercadonaModule],
  controllers: [CatalogController],
  providers: [CatalogSyncService, SyncApiKeyGuard],
  exports: [CatalogSyncService],
})
export class CatalogModule {}
