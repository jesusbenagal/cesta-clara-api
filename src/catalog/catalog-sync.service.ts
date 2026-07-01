import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { and, eq, inArray, not, sql } from 'drizzle-orm';

import { DRIZZLE } from '../database/database.constants';
import { Database } from '../database/database.types';
import {
  catalogSyncJobs,
  categories,
  postalCodes,
  productPriceHistory,
  products,
} from '../database/schema';
import { MercadonaClient } from '../mercadona/mercadona.client';
import { MercadonaMapper } from '../mercadona/mercadona.mapper';
import {
  MercadonaCategoryCandidate,
  MercadonaProductCandidate,
} from '../mercadona/mercadona-normalized.types';
import { CatalogSyncResult } from './catalog.types';

type FailedCategorySync = {
  externalId: string;
  name: string;
  errorMessage: string;
};

@Injectable()
export class CatalogSyncService implements OnModuleInit {
  private readonly logger = new Logger(CatalogSyncService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly configService: ConfigService,
    private readonly mercadonaClient: MercadonaClient,
    private readonly mercadonaMapper: MercadonaMapper,
    private readonly schedulerRegistry: SchedulerRegistry,
  ) {}

  onModuleInit(): void {
    const enabled = this.configService.getOrThrow<boolean>(
      'MERCADONA_SYNC_ENABLED',
    );

    if (!enabled) {
      this.logger.log('Mercadona catalog sync cron is disabled');
      return;
    }

    this.registerCatalogSyncCron();
  }

  private registerCatalogSyncCron(): void {
    const cronExpression =
      this.configService.get<string>('MERCADONA_SYNC_CRON') ?? '0 0 3 * * *';

    const jobName = 'mercadona-catalog-sync';

    const existingJobs = this.schedulerRegistry.getCronJobs();

    if (existingJobs.has(jobName)) {
      this.schedulerRegistry.deleteCronJob(jobName);
    }

    const job = CronJob.from({
      cronTime: cronExpression,
      onTick: () => {
        void this.handleCatalogSyncCron();
      },
      start: false,
      timeZone: 'Europe/Madrid',
    });

    this.schedulerRegistry.addCronJob(jobName, job);
    job.start();

    this.logger.log({
      message: 'Mercadona catalog sync cron registered',
      jobName,
      cronExpression,
      timeZone: 'Europe/Madrid',
    });
  }

  private async handleCatalogSyncCron(): Promise<void> {
    const enabled = this.configService.getOrThrow<boolean>(
      'MERCADONA_SYNC_ENABLED',
    );

    this.logger.log({
      message: 'Mercadona catalog sync cron triggered',
      enabled,
    });

    if (!enabled) {
      this.logger.log(
        'Mercadona catalog sync cron skipped because it is disabled',
      );
      return;
    }

    const postalCode = this.configService.getOrThrow<string>(
      'MERCADONA_DEFAULT_POSTAL_CODE',
    );

    try {
      await this.syncCatalog(postalCode);
    } catch (error) {
      this.logger.error({
        message: 'Mercadona catalog sync cron failed',
        errorMessage:
          error instanceof Error ? error.message : 'Unknown cron sync error',
      });
    }
  }

  async syncCatalog(postalCodeInput?: string): Promise<CatalogSyncResult> {
    const startedAt = new Date();

    const postalCode =
      postalCodeInput ??
      this.configService.getOrThrow<string>('MERCADONA_DEFAULT_POSTAL_CODE');

    const requestDelayMs = this.configService.getOrThrow<number>(
      'MERCADONA_SYNC_REQUEST_DELAY_MS',
    );

    const postalCodeRow = await this.upsertPostalCode(postalCode);

    await this.ensureNoRunningSync(postalCodeRow.id);

    const [job] = await this.db
      .insert(catalogSyncJobs)
      .values({
        postalCodeId: postalCodeRow.id,
        status: 'running',
        startedAt,
      })
      .returning();

    try {
      this.logger.log(`Starting Mercadona catalog sync for CP ${postalCode}`);

      await this.mercadonaClient.changePostalCode(postalCode);

      const categoriesResponse = await this.mercadonaClient.getCategories();

      const categoryCandidates =
        this.mercadonaMapper.mapCategoriesResponse(categoriesResponse);

      await this.upsertCategories(postalCodeRow.id, categoryCandidates);

      const leafCategories = this.getLeafCategories(categoryCandidates);

      const seenProductExternalIds = new Set<string>();

      let totalProducts = 0;
      let insertedProducts = 0;
      let updatedProducts = 0;
      let skippedProducts = 0;

      const failedCategories: FailedCategorySync[] = [];

      for (const categoryCandidate of leafCategories) {
        await this.delay(requestDelayMs);

        try {
          this.logger.debug(
            `Syncing Mercadona category ${categoryCandidate.externalId} - ${categoryCandidate.name}`,
          );

          const externalCategory = await this.mercadonaClient.getCategory(
            categoryCandidate.externalId,
          );

          const mapped =
            this.mercadonaMapper.mapCategoryWithProducts(externalCategory);

          skippedProducts += mapped.skippedProducts;

          const detailCategories = this.normalizeDetailCategories(
            categoryCandidate,
            mapped.categories,
          );

          await this.upsertCategories(postalCodeRow.id, detailCategories);

          for (const productCandidate of mapped.products) {
            seenProductExternalIds.add(productCandidate.externalId);

            const result = await this.upsertProduct(
              postalCodeRow.id,
              productCandidate,
            );

            totalProducts += 1;

            if (result === 'inserted') {
              insertedProducts += 1;
            }

            if (result === 'updated') {
              updatedProducts += 1;
            }
          }
        } catch (error) {
          const errorMessage =
            error instanceof Error
              ? error.message
              : 'Unknown category sync error';

          failedCategories.push({
            externalId: categoryCandidate.externalId,
            name: categoryCandidate.name,
            errorMessage,
          });

          this.logger.warn({
            message:
              'Mercadona category sync failed. Continuing with next category.',
            externalId: categoryCandidate.externalId,
            name: categoryCandidate.name,
            errorMessage,
          });
        }
      }
      let deactivatedProducts = 0;

      if (failedCategories.length === 0) {
        deactivatedProducts = await this.deactivateMissingProducts(
          postalCodeRow.id,
          [...seenProductExternalIds],
        );
      } else {
        this.logger.warn({
          message:
            'Skipping product deactivation because catalog sync finished partially.',
          failedCategoriesCount: failedCategories.length,
        });
      }

      const isPartial = failedCategories.length > 0;
      const finishedAt = new Date();

      await this.db
        .update(catalogSyncJobs)
        .set({
          status: 'success',
          finishedAt,
          totalCategories: categoryCandidates.length,
          totalProducts,
          insertedProducts,
          updatedProducts,
          deactivatedProducts,
          metadata: {
            isPartial,
            leafCategories: leafCategories.length,
            skippedProducts,
            failedCategoriesCount: failedCategories.length,
            failedCategories,
            productDeactivationSkipped: isPartial,
          },
        })
        .where(eq(catalogSyncJobs.id, job.id));

      this.logger.log(
        `Mercadona catalog sync finished for CP ${postalCode}. Products: ${totalProducts}`,
      );

      return {
        jobId: job.id,
        postalCode,
        status: 'success',
        isPartial,
        totalCategories: categoryCandidates.length,
        totalProducts,
        insertedProducts,
        updatedProducts,
        deactivatedProducts,
        skippedProducts,
        failedCategoriesCount: failedCategories.length,
        failedCategories,
        startedAt,
        finishedAt,
      };
    } catch (error) {
      const finishedAt = new Date();

      const errorMessage =
        error instanceof Error ? error.message : 'Unknown sync error';

      await this.db
        .update(catalogSyncJobs)
        .set({
          status: 'failed',
          finishedAt,
          errorMessage,
        })
        .where(eq(catalogSyncJobs.id, job.id));

      this.logger.error({
        message: 'Mercadona catalog sync failed',
        postalCode,
        error: error as unknown,
      });

      return {
        jobId: job.id,
        postalCode,
        status: 'failed',
        isPartial: false,
        totalCategories: 0,
        totalProducts: 0,
        insertedProducts: 0,
        updatedProducts: 0,
        deactivatedProducts: 0,
        skippedProducts: 0,
        failedCategoriesCount: 0,
        failedCategories: [],
        startedAt,
        finishedAt,
      };
    }
  }

  async retryFailedCategories(jobId: string) {
    const startedAt = new Date();

    const [sourceJob] = await this.db
      .select({
        id: catalogSyncJobs.id,
        postalCodeId: catalogSyncJobs.postalCodeId,
        postalCode: postalCodes.code,
        metadata: catalogSyncJobs.metadata,
      })
      .from(catalogSyncJobs)
      .innerJoin(postalCodes, eq(catalogSyncJobs.postalCodeId, postalCodes.id))
      .where(eq(catalogSyncJobs.id, jobId))
      .limit(1);

    if (!sourceJob) {
      throw new NotFoundException('Catalog sync job not found');
    }

    const failedCategories = this.getFailedCategoriesFromMetadata(
      sourceJob.metadata,
    );

    if (failedCategories.length === 0) {
      throw new BadRequestException('This sync job has no failed categories');
    }

    await this.ensureNoRunningSync(sourceJob.postalCodeId);

    const [retryJob] = await this.db
      .insert(catalogSyncJobs)
      .values({
        postalCodeId: sourceJob.postalCodeId,
        status: 'running',
        startedAt,
        metadata: {
          retryOfJobId: sourceJob.id,
          retryFailedCategoriesCount: failedCategories.length,
        },
      })
      .returning();

    const requestDelayMs = this.configService.getOrThrow<number>(
      'MERCADONA_SYNC_REQUEST_DELAY_MS',
    );

    let totalProducts = 0;
    let insertedProducts = 0;
    let updatedProducts = 0;
    let skippedProducts = 0;

    const stillFailedCategories: FailedCategorySync[] = [];

    try {
      await this.mercadonaClient.changePostalCode(sourceJob.postalCode);

      const categoryCandidates = await this.getCategoriesByExternalIds(
        sourceJob.postalCodeId,
        failedCategories.map((category) => category.externalId),
      );

      for (const categoryCandidate of categoryCandidates) {
        await this.delay(requestDelayMs);

        try {
          this.logger.debug(
            `Retrying Mercadona category ${categoryCandidate.externalId} - ${categoryCandidate.name}`,
          );

          const externalCategory = await this.mercadonaClient.getCategory(
            categoryCandidate.externalId,
          );

          const mapped =
            this.mercadonaMapper.mapCategoryWithProducts(externalCategory);

          skippedProducts += mapped.skippedProducts;

          const detailCategories = this.normalizeDetailCategories(
            categoryCandidate,
            mapped.categories,
          );

          await this.upsertCategories(sourceJob.postalCodeId, detailCategories);

          for (const productCandidate of mapped.products) {
            const result = await this.upsertProduct(
              sourceJob.postalCodeId,
              productCandidate,
            );

            totalProducts += 1;

            if (result === 'inserted') {
              insertedProducts += 1;
            }

            if (result === 'updated') {
              updatedProducts += 1;
            }
          }
        } catch (error) {
          const errorMessage =
            error instanceof Error
              ? error.message
              : 'Unknown category retry error';

          stillFailedCategories.push({
            externalId: categoryCandidate.externalId,
            name: categoryCandidate.name,
            errorMessage,
          });

          this.logger.warn({
            message: 'Mercadona category retry failed',
            externalId: categoryCandidate.externalId,
            name: categoryCandidate.name,
            errorMessage,
          });
        }
      }

      const isPartial = stillFailedCategories.length > 0;
      const finishedAt = new Date();

      await this.db
        .update(catalogSyncJobs)
        .set({
          status: 'success',
          finishedAt,
          totalCategories: categoryCandidates.length,
          totalProducts,
          insertedProducts,
          updatedProducts,
          deactivatedProducts: 0,
          metadata: {
            retryOfJobId: sourceJob.id,
            isRetry: true,
            isPartial,
            retriedCategoriesCount: categoryCandidates.length,
            skippedProducts,
            failedCategoriesCount: stillFailedCategories.length,
            failedCategories: stillFailedCategories,
            productDeactivationSkipped: true,
          },
        })
        .where(eq(catalogSyncJobs.id, retryJob.id));

      return {
        jobId: retryJob.id,
        retryOfJobId: sourceJob.id,
        postalCode: sourceJob.postalCode,
        status: 'success',
        isPartial,
        retriedCategoriesCount: categoryCandidates.length,
        totalProducts,
        insertedProducts,
        updatedProducts,
        deactivatedProducts: 0,
        skippedProducts,
        failedCategoriesCount: stillFailedCategories.length,
        failedCategories: stillFailedCategories,
        startedAt,
        finishedAt,
      };
    } catch (error) {
      const finishedAt = new Date();

      const errorMessage =
        error instanceof Error ? error.message : 'Unknown retry sync error';

      await this.db
        .update(catalogSyncJobs)
        .set({
          status: 'failed',
          finishedAt,
          errorMessage,
        })
        .where(eq(catalogSyncJobs.id, retryJob.id));

      throw error;
    }
  }

  private getFailedCategoriesFromMetadata(
    metadata: unknown,
  ): FailedCategorySync[] {
    if (!metadata || typeof metadata !== 'object') {
      return [];
    }

    const failedCategories = (metadata as { failedCategories?: unknown })
      .failedCategories;

    if (!Array.isArray(failedCategories)) {
      return [];
    }

    return failedCategories
      .map((category): FailedCategorySync | null => {
        if (!category || typeof category !== 'object') {
          return null;
        }

        const rawCategory = category as Record<string, unknown>;

        if (
          typeof rawCategory.externalId !== 'string' ||
          typeof rawCategory.name !== 'string'
        ) {
          return null;
        }

        return {
          externalId: rawCategory.externalId,
          name: rawCategory.name,
          errorMessage:
            typeof rawCategory.errorMessage === 'string'
              ? rawCategory.errorMessage
              : 'Unknown previous error',
        };
      })
      .filter((category): category is FailedCategorySync => category !== null);
  }

  private async getCategoriesByExternalIds(
    postalCodeId: string,
    externalIds: string[],
  ): Promise<MercadonaCategoryCandidate[]> {
    if (externalIds.length === 0) {
      return [];
    }

    const rows = await this.db
      .select({
        externalId: categories.externalId,
        name: categories.name,
        parentExternalId: categories.parentExternalId,
        level: categories.level,
        sortOrder: categories.sortOrder,
        rawData: categories.rawData,
      })
      .from(categories)
      .where(
        and(
          eq(categories.postalCodeId, postalCodeId),
          inArray(categories.externalId, externalIds),
        ),
      );

    return rows.map((row) => ({
      externalId: row.externalId,
      name: row.name,
      parentExternalId: row.parentExternalId,
      level: row.level,
      sortOrder: row.sortOrder,
      rawData: row.rawData,
    }));
  }

  private async upsertPostalCode(code: string) {
    const now = new Date();

    const [postalCodeRow] = await this.db
      .insert(postalCodes)
      .values({
        code,
        isActive: true,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: postalCodes.code,
        set: {
          isActive: true,
          updatedAt: now,
        },
      })
      .returning();

    return postalCodeRow;
  }

  private async upsertCategories(
    postalCodeId: string,
    categoryCandidates: MercadonaCategoryCandidate[],
  ): Promise<void> {
    const now = new Date();

    for (const categoryCandidate of categoryCandidates) {
      await this.db
        .insert(categories)
        .values({
          postalCodeId,
          externalId: categoryCandidate.externalId,
          name: categoryCandidate.name,
          parentExternalId: categoryCandidate.parentExternalId,
          level: categoryCandidate.level,
          sortOrder: categoryCandidate.sortOrder,
          isActive: true,
          lastSeenAt: now,
          rawData: categoryCandidate.rawData,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [categories.postalCodeId, categories.externalId],
          set: {
            name: sql`excluded.name`,
            parentExternalId: sql`excluded.parent_external_id`,
            level: sql`excluded.level`,
            sortOrder: sql`excluded.sort_order`,
            isActive: true,
            lastSeenAt: now,
            rawData: sql`excluded.raw_data`,
            updatedAt: now,
          },
        });
    }
  }

  private async upsertProduct(
    postalCodeId: string,
    productCandidate: MercadonaProductCandidate,
  ): Promise<'inserted' | 'updated' | 'unchanged'> {
    const now = new Date();

    const [categoryRow] = await this.db
      .select({
        id: categories.id,
      })
      .from(categories)
      .where(
        and(
          eq(categories.postalCodeId, postalCodeId),
          eq(categories.externalId, productCandidate.categoryExternalId),
        ),
      )
      .limit(1);

    const [existingProduct] = await this.db
      .select()
      .from(products)
      .where(
        and(
          eq(products.postalCodeId, postalCodeId),
          eq(products.externalId, productCandidate.externalId),
        ),
      )
      .limit(1);

    const hasPriceChanged =
      !existingProduct ||
      existingProduct.priceCents !== productCandidate.priceCents ||
      existingProduct.unitPriceCents !== productCandidate.unitPriceCents;

    const [productRow] = await this.db
      .insert(products)
      .values({
        postalCodeId,
        categoryId: categoryRow?.id ?? null,
        externalId: productCandidate.externalId,
        name: productCandidate.name,
        displayName: productCandidate.displayName,
        brand: productCandidate.brand,
        slug: productCandidate.slug,
        thumbnailUrl: productCandidate.thumbnailUrl,
        priceCents: productCandidate.priceCents,
        unitPriceCents: productCandidate.unitPriceCents,
        unitName: productCandidate.unitName,
        currency: productCandidate.currency,
        isActive: true,
        lastSeenAt: now,
        rawData: productCandidate.rawData,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [products.postalCodeId, products.externalId],
        set: {
          categoryId: categoryRow?.id ?? null,
          name: sql`excluded.name`,
          displayName: sql`excluded.display_name`,
          brand: sql`excluded.brand`,
          slug: sql`excluded.slug`,
          thumbnailUrl: sql`excluded.thumbnail_url`,
          priceCents: sql`excluded.price_cents`,
          unitPriceCents: sql`excluded.unit_price_cents`,
          unitName: sql`excluded.unit_name`,
          currency: sql`excluded.currency`,
          isActive: true,
          lastSeenAt: now,
          rawData: sql`excluded.raw_data`,
          updatedAt: now,
        },
      })
      .returning();

    if (hasPriceChanged) {
      await this.db.insert(productPriceHistory).values({
        productId: productRow.id,
        postalCodeId,
        priceCents: productCandidate.priceCents,
        unitPriceCents: productCandidate.unitPriceCents,
        currency: productCandidate.currency,
        source: existingProduct ? 'sync-price-change' : 'sync-initial',
        recordedAt: now,
      });
    }

    if (!existingProduct) {
      return 'inserted';
    }

    if (hasPriceChanged) {
      return 'updated';
    }

    return 'unchanged';
  }

  private async deactivateMissingProducts(
    postalCodeId: string,
    seenExternalIds: string[],
  ): Promise<number> {
    if (seenExternalIds.length === 0) {
      return 0;
    }

    const now = new Date();

    const rows = await this.db
      .update(products)
      .set({
        isActive: false,
        updatedAt: now,
      })
      .where(
        and(
          eq(products.postalCodeId, postalCodeId),
          eq(products.isActive, true),
          not(inArray(products.externalId, seenExternalIds)),
        ),
      )
      .returning({
        id: products.id,
      });

    return rows.length;
  }

  private getLeafCategories(
    categoryCandidates: MercadonaCategoryCandidate[],
  ): MercadonaCategoryCandidate[] {
    const parentExternalIds = new Set(
      categoryCandidates
        .map((category) => category.parentExternalId)
        .filter((parentExternalId): parentExternalId is string =>
          Boolean(parentExternalId),
        ),
    );

    return categoryCandidates.filter(
      (category) => !parentExternalIds.has(category.externalId),
    );
  }

  private delay(ms: number): Promise<void> {
    if (ms <= 0) {
      return Promise.resolve();
    }

    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private normalizeDetailCategories(
    parentCategory: MercadonaCategoryCandidate,
    detailCategories: MercadonaCategoryCandidate[],
  ): MercadonaCategoryCandidate[] {
    return detailCategories
      .filter((category) => category.externalId !== parentCategory.externalId)
      .map((category) => ({
        ...category,
        level: parentCategory.level + category.level,
        parentExternalId:
          category.parentExternalId === parentCategory.externalId
            ? parentCategory.externalId
            : category.parentExternalId,
      }));
  }

  private async ensureNoRunningSync(postalCodeId: string): Promise<void> {
    const [runningJob] = await this.db
      .select({
        id: catalogSyncJobs.id,
        startedAt: catalogSyncJobs.startedAt,
      })
      .from(catalogSyncJobs)
      .where(
        and(
          eq(catalogSyncJobs.postalCodeId, postalCodeId),
          eq(catalogSyncJobs.status, 'running'),
        ),
      )
      .limit(1);

    if (runningJob) {
      throw new ConflictException({
        message: 'A catalog sync is already running for this postal code',
        runningJobId: runningJob.id,
        startedAt: runningJob.startedAt,
      });
    }
  }
}
