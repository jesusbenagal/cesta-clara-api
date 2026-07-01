import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Logger,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { desc, eq } from 'drizzle-orm';

import { SyncApiKeyGuard } from '../common/guards/sync-api-key.guard';
import { DRIZZLE } from '../database/database.constants';
import { Database } from '../database/database.types';
import { catalogSyncJobs, postalCodes } from '../database/schema';
import { CatalogSyncService } from './catalog-sync.service';
import { SyncCatalogDto } from './dto/sync-catalog.dto';

@ApiTags('catalog')
@Controller('catalog')
export class CatalogController {
  private readonly logger = new Logger(CatalogController.name);

  constructor(
    private readonly catalogSyncService: CatalogSyncService,
    @Inject(DRIZZLE) private readonly db: Database,
  ) {}

  @Post('sync')
  @UseGuards(SyncApiKeyGuard)
  @ApiHeader({
    name: 'x-api-key',
    required: true,
    description: 'API key para lanzar sincronizaciones manuales',
  })
  @ApiOperation({
    summary: 'Sincronizar catálogo de Mercadona',
    description:
      'Lanza una sincronización manual de categorías, productos e histórico de precios.',
  })
  sync(@Body() dto: SyncCatalogDto) {
    return this.catalogSyncService.syncCatalog(dto.postalCode);
  }

  @Post('sync/scheduled')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(SyncApiKeyGuard)
  @ApiHeader({
    name: 'x-api-key',
    required: true,
    description: 'API key para lanzar sincronizaciones programadas',
  })
  @ApiOperation({
    summary: 'Lanzar sincronización programada',
    description:
      'Endpoint pensado para GitHub Actions. Responde rápido y deja la sincronización ejecutándose en segundo plano.',
  })
  syncScheduled(@Body() dto: SyncCatalogDto) {
    void this.catalogSyncService.syncCatalog(dto.postalCode).catch((error) => {
      this.logger.error({
        message: 'Scheduled catalog sync failed',
        errorMessage:
          error instanceof Error
            ? error.message
            : 'Unknown scheduled sync error',
      });
    });

    return {
      status: 'accepted',
      message: 'Catalog sync accepted',
      postalCode: dto.postalCode,
    };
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
  @UseGuards(SyncApiKeyGuard)
  @ApiHeader({
    name: 'x-api-key',
    required: true,
    description: 'API key para reintentar categorías fallidas',
  })
  @ApiOperation({
    summary: 'Reintentar categorías fallidas de un job de sincronización',
  })
  retryFailedCategories(@Param('id') id: string) {
    return this.catalogSyncService.retryFailedCategories(id);
  }
}
