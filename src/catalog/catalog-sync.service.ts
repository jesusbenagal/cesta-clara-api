import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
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
export class CatalogSyncService {
  private readonly logger = new Logger(CatalogSyncService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly configService: ConfigService,
    private readonly mercadonaClient: MercadonaClient,
    private readonly mercadonaMapper: MercadonaMapper,
  ) {}

  @Cron('0 3 * * *')
  async syncCatalogByCron(): Promise<void> {
    const enabled = this.configService.get<boolean>(
      'MERCADONA_SYNC_ENABLED',
      false,
    );

    if (!enabled) {
      return;
    }

    const postalCode = this.configService.getOrThrow<string>(
      'MERCADONA_DEFAULT_POSTAL_CODE',
    );

    await this.syncCatalog(postalCode);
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
}
