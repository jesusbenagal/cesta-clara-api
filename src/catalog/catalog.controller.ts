import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { desc, eq } from 'drizzle-orm';
import { Inject } from '@nestjs/common';

import { DRIZZLE } from '../database/database.constants';
import { Database } from '../database/database.types';
import { catalogSyncJobs, postalCodes } from '../database/schema';
import { CatalogSyncService } from './catalog-sync.service';
import { SyncCatalogDto } from './dto/sync-catalog.dto';

@ApiTags('catalog')
@Controller('catalog')
export class CatalogController {
  constructor(
    private readonly catalogSyncService: CatalogSyncService,
    @Inject(DRIZZLE) private readonly db: Database,
  ) {}

  @Post('sync')
  @ApiOperation({
    summary: 'Sincronizar catálogo de Mercadona',
    description:
      'Lanza una sincronización manual de categorías, productos e histórico de precios.',
  })
  sync(@Body() dto: SyncCatalogDto) {
    return this.catalogSyncService.syncCatalog(dto.postalCode);
  }

  @Get('sync-jobs')
  @ApiOperation({
    summary: 'Consultar últimos jobs de sincronización',
  })
  async getSyncJobs() {
    return this.db
      .select({
        id: catalogSyncJobs.id,
        postalCode: postalCodes.code,
        status: catalogSyncJobs.status,
        startedAt: catalogSyncJobs.startedAt,
        finishedAt: catalogSyncJobs.finishedAt,
        totalCategories: catalogSyncJobs.totalCategories,
        totalProducts: catalogSyncJobs.totalProducts,
        insertedProducts: catalogSyncJobs.insertedProducts,
        updatedProducts: catalogSyncJobs.updatedProducts,
        deactivatedProducts: catalogSyncJobs.deactivatedProducts,
        errorMessage: catalogSyncJobs.errorMessage,
        metadata: catalogSyncJobs.metadata,
      })
      .from(catalogSyncJobs)
      .leftJoin(postalCodes, eq(catalogSyncJobs.postalCodeId, postalCodes.id))
      .orderBy(desc(catalogSyncJobs.startedAt))
      .limit(20);
  }

  @Get('sync-jobs/:id')
  @ApiOperation({
    summary: 'Consultar detalle de un job de sincronización',
  })
  async getSyncJob(@Param('id') id: string) {
    const [job] = await this.db
      .select({
        id: catalogSyncJobs.id,
        postalCode: postalCodes.code,
        status: catalogSyncJobs.status,
        startedAt: catalogSyncJobs.startedAt,
        finishedAt: catalogSyncJobs.finishedAt,
        totalCategories: catalogSyncJobs.totalCategories,
        totalProducts: catalogSyncJobs.totalProducts,
        insertedProducts: catalogSyncJobs.insertedProducts,
        updatedProducts: catalogSyncJobs.updatedProducts,
        deactivatedProducts: catalogSyncJobs.deactivatedProducts,
        errorMessage: catalogSyncJobs.errorMessage,
        metadata: catalogSyncJobs.metadata,
      })
      .from(catalogSyncJobs)
      .leftJoin(postalCodes, eq(catalogSyncJobs.postalCodeId, postalCodes.id))
      .where(eq(catalogSyncJobs.id, id))
      .limit(1);

    return job;
  }

  @Post('sync-jobs/:id/retry-failed-categories')
  @ApiOperation({
    summary: 'Reintentar categorías fallidas de un job de sincronización',
  })
  retryFailedCategories(@Param('id') id: string) {
    return this.catalogSyncService.retryFailedCategories(id);
  }
}
