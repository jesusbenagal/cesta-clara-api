import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, asc, eq, gte, sql, type SQL } from 'drizzle-orm';

import { DRIZZLE } from '../database/database.constants';
import { Database } from '../database/database.types';
import { postalCodes, productPriceHistory, products } from '../database/schema';
import { PriceChangesQueryDto } from './dto/price-changes-query.dto';
import { ProductPriceTimelineQueryDto } from './dto/product-price-timeline-query.dto';

type PriceChangeDirection = 'all' | 'increase' | 'decrease';

type PriceChangeDbRow = {
  product_id: string;
  external_id: string;
  name: string;
  display_name: string | null;
  thumbnail_url: string | null;
  postal_code: string;
  previous_price_cents: number;
  current_price_cents: number;
  previous_unit_price_cents: number | null;
  current_unit_price_cents: number | null;
  previous_recorded_at: Date | string;
  recorded_at: Date | string;
};

@Injectable()
export class PriceTrackingService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly configService: ConfigService,
  ) {}

  async findChanges(query: PriceChangesQueryDto) {
    return this.getPriceChanges(query, 'all');
  }

  async findIncreases(query: PriceChangesQueryDto) {
    return this.getPriceChanges(query, 'increase');
  }

  async findDecreases(query: PriceChangesQueryDto) {
    return this.getPriceChanges(query, 'decrease');
  }

  async getSummary(query: PriceChangesQueryDto) {
    const changes = await this.getPriceChanges(
      {
        ...query,
        limit: 1000,
      },
      'all',
    );

    const increases = changes.data.filter(
      (change) => change.differenceCents > 0,
    );
    const decreases = changes.data.filter(
      (change) => change.differenceCents < 0,
    );

    const totalDifferenceCents = changes.data.reduce(
      (sum, change) => sum + change.differenceCents,
      0,
    );

    const totalAbsoluteDifferenceCents = changes.data.reduce(
      (sum, change) => sum + Math.abs(change.differenceCents),
      0,
    );

    return {
      postalCode: changes.postalCode,
      days: changes.days,
      totalChanges: changes.data.length,
      totalIncreases: increases.length,
      totalDecreases: decreases.length,
      totalDifferenceCents,
      totalDifference: this.centsToEuros(totalDifferenceCents),
      totalAbsoluteDifferenceCents,
      totalAbsoluteDifference: this.centsToEuros(totalAbsoluteDifferenceCents),
      biggestIncreases: increases.slice(0, 10),
      biggestDecreases: decreases.slice(0, 10),
    };
  }

  async getProductTimeline(
    productId: string,
    query: ProductPriceTimelineQueryDto,
  ) {
    const postalCode =
      query.postalCode ??
      this.configService.getOrThrow<string>('MERCADONA_DEFAULT_POSTAL_CODE');

    const days = query.days ?? 365;

    const fromDate = new Date();
    fromDate.setDate(fromDate.getDate() - days);

    const [product] = await this.db
      .select({
        id: products.id,
        externalId: products.externalId,
        name: products.name,
        displayName: products.displayName,
        thumbnailUrl: products.thumbnailUrl,
        currentPriceCents: products.priceCents,
        currentUnitPriceCents: products.unitPriceCents,
        unitName: products.unitName,
        currency: products.currency,
        postalCode: postalCodes.code,
        updatedAt: products.updatedAt,
      })
      .from(products)
      .innerJoin(postalCodes, eq(products.postalCodeId, postalCodes.id))
      .where(and(eq(products.id, productId), eq(postalCodes.code, postalCode)))
      .limit(1);

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const conditions: SQL[] = [
      eq(productPriceHistory.productId, productId),
      eq(postalCodes.code, postalCode),
      gte(productPriceHistory.recordedAt, fromDate),
    ];

    const historyRows = await this.db
      .select({
        priceCents: productPriceHistory.priceCents,
        unitPriceCents: productPriceHistory.unitPriceCents,
        currency: productPriceHistory.currency,
        source: productPriceHistory.source,
        recordedAt: productPriceHistory.recordedAt,
      })
      .from(productPriceHistory)
      .innerJoin(
        postalCodes,
        eq(productPriceHistory.postalCodeId, postalCodes.id),
      )
      .where(and(...conditions))
      .orderBy(asc(productPriceHistory.recordedAt));

    const points = historyRows.map((row) => ({
      recordedAt: row.recordedAt,
      priceCents: row.priceCents,
      price: this.centsToEuros(row.priceCents),
      unitPriceCents: row.unitPriceCents,
      unitPrice:
        row.unitPriceCents === null
          ? null
          : this.centsToEuros(row.unitPriceCents),
      currency: row.currency,
      source: row.source,
    }));

    return {
      product: {
        id: product.id,
        externalId: product.externalId,
        name: product.name,
        displayName: product.displayName,
        thumbnailUrl: product.thumbnailUrl,
        currentPriceCents: product.currentPriceCents,
        currentPrice: this.centsToEuros(product.currentPriceCents),
        currentUnitPriceCents: product.currentUnitPriceCents,
        currentUnitPrice:
          product.currentUnitPriceCents === null
            ? null
            : this.centsToEuros(product.currentUnitPriceCents),
        unitName: product.unitName,
        currency: product.currency,
        postalCode: product.postalCode,
        updatedAt: product.updatedAt,
      },
      days,
      totalPoints: points.length,
      points,
      summary: this.buildTimelineSummary(points),
    };
  }

  private async getPriceChanges(
    query: PriceChangesQueryDto,
    direction: PriceChangeDirection,
  ) {
    const postalCode =
      query.postalCode ??
      this.configService.getOrThrow<string>('MERCADONA_DEFAULT_POSTAL_CODE');

    const days = query.days ?? 30;
    const limit = query.limit ?? 50;

    const fromDate = new Date();
    fromDate.setDate(fromDate.getDate() - days);

    const directionCondition = this.getDirectionCondition(direction);

    const result = await this.db.execute(sql`
  with ordered_price_history as (
    select
      pph.product_id,
      p.external_id,
      p.name,
      p.display_name,
      p.thumbnail_url,
      pc.code as postal_code,
      lag(pph.price_cents) over (
        partition by pph.product_id, pph.postal_code_id
        order by pph.recorded_at
      ) as previous_price_cents,
      pph.price_cents as current_price_cents,
      lag(pph.unit_price_cents) over (
        partition by pph.product_id, pph.postal_code_id
        order by pph.recorded_at
      ) as previous_unit_price_cents,
      pph.unit_price_cents as current_unit_price_cents,
      lag(pph.recorded_at) over (
        partition by pph.product_id, pph.postal_code_id
        order by pph.recorded_at
      ) as previous_recorded_at,
      pph.recorded_at
    from product_price_history pph
    inner join products p on p.id = pph.product_id
    inner join postal_codes pc on pc.id = pph.postal_code_id
    where pc.code = ${postalCode}
  )
  select
    product_id,
    external_id,
    name,
    display_name,
    thumbnail_url,
    postal_code,
    previous_price_cents,
    current_price_cents,
    previous_unit_price_cents,
    current_unit_price_cents,
    previous_recorded_at,
    recorded_at
  from ordered_price_history
  where previous_price_cents is not null
    and current_price_cents <> previous_price_cents
    and recorded_at >= ${fromDate}
    and ${directionCondition}
  order by abs(current_price_cents - previous_price_cents) desc, recorded_at desc
  limit ${limit};
`);

    const rows = (result.rows ?? []) as unknown as PriceChangeDbRow[];

    return {
      postalCode,
      days,
      limit,
      total: rows.length,
      data: rows.map((row) => this.mapPriceChange(row)),
    };
  }

  private getDirectionCondition(direction: PriceChangeDirection) {
    if (direction === 'increase') {
      return sql`current_price_cents > previous_price_cents`;
    }

    if (direction === 'decrease') {
      return sql`current_price_cents < previous_price_cents`;
    }

    return sql`true`;
  }

  private mapPriceChange(row: PriceChangeDbRow) {
    const previousPriceCents = Number(row.previous_price_cents);
    const currentPriceCents = Number(row.current_price_cents);
    const differenceCents = currentPriceCents - previousPriceCents;

    const previousUnitPriceCents =
      row.previous_unit_price_cents === null
        ? null
        : Number(row.previous_unit_price_cents);

    const currentUnitPriceCents =
      row.current_unit_price_cents === null
        ? null
        : Number(row.current_unit_price_cents);

    return {
      productId: row.product_id,
      externalId: row.external_id,
      name: row.name,
      displayName: row.display_name,
      thumbnailUrl: row.thumbnail_url,
      postalCode: row.postal_code,

      previousPriceCents,
      currentPriceCents,
      differenceCents,

      previousPrice: this.centsToEuros(previousPriceCents),
      currentPrice: this.centsToEuros(currentPriceCents),
      difference: this.centsToEuros(differenceCents),

      differencePercent:
        previousPriceCents === 0
          ? null
          : Number(((differenceCents / previousPriceCents) * 100).toFixed(2)),

      previousUnitPriceCents,
      currentUnitPriceCents,
      previousUnitPrice:
        previousUnitPriceCents === null
          ? null
          : this.centsToEuros(previousUnitPriceCents),
      currentUnitPrice:
        currentUnitPriceCents === null
          ? null
          : this.centsToEuros(currentUnitPriceCents),

      previousRecordedAt: row.previous_recorded_at,
      recordedAt: row.recorded_at,
    };
  }

  private centsToEuros(cents: number): number {
    return Number((cents / 100).toFixed(2));
  }

  private buildTimelineSummary(
    points: {
      priceCents: number;
      price: number;
      recordedAt: Date | string;
    }[],
  ) {
    if (points.length === 0) {
      return {
        firstPrice: null,
        lastPrice: null,
        minPrice: null,
        maxPrice: null,
        difference: null,
        differencePercent: null,
        hasChanges: false,
      };
    }

    const firstPoint = points[0];
    const lastPoint = points[points.length - 1];

    const prices = points.map((point) => point.priceCents);

    const minPriceCents = Math.min(...prices);
    const maxPriceCents = Math.max(...prices);
    const differenceCents = lastPoint.priceCents - firstPoint.priceCents;

    return {
      firstPriceCents: firstPoint.priceCents,
      firstPrice: this.centsToEuros(firstPoint.priceCents),
      firstRecordedAt: firstPoint.recordedAt,

      lastPriceCents: lastPoint.priceCents,
      lastPrice: this.centsToEuros(lastPoint.priceCents),
      lastRecordedAt: lastPoint.recordedAt,

      minPriceCents,
      minPrice: this.centsToEuros(minPriceCents),

      maxPriceCents,
      maxPrice: this.centsToEuros(maxPriceCents),

      differenceCents,
      difference: this.centsToEuros(differenceCents),

      differencePercent:
        firstPoint.priceCents === 0
          ? null
          : Number(
              ((differenceCents / firstPoint.priceCents) * 100).toFixed(2),
            ),

      hasChanges: new Set(prices).size > 1,
    };
  }
}
