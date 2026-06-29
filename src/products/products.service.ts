import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SQL, and, asc, count, eq, gte, ilike, lte, or } from 'drizzle-orm';

import { DRIZZLE } from '../database/database.constants';
import { Database } from '../database/database.types';
import {
  categories,
  postalCodes,
  productPriceHistory,
  products,
} from '../database/schema';
import { ListProductsQueryDto } from './dto/list-products-query.dto';
import { PriceHistoryQueryDto } from './dto/price-history-query.dto';

@Injectable()
export class ProductsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly configService: ConfigService,
  ) {}

  async findAll(query: ListProductsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    const postalCode =
      query.postalCode ??
      this.configService.getOrThrow<string>('MERCADONA_DEFAULT_POSTAL_CODE');

    const conditions: SQL[] = [eq(postalCodes.code, postalCode)];

    if (query.activeOnly ?? true) {
      conditions.push(eq(products.isActive, true));
    }

    if (query.search?.trim()) {
      const searchPattern = `%${query.search.trim()}%`;

      conditions.push(
        or(
          ilike(products.name, searchPattern),
          ilike(products.displayName, searchPattern),
        )!,
      );
    }

    const where = and(...conditions);

    const items = await this.db
      .select({
        id: products.id,
        externalId: products.externalId,
        name: products.name,
        displayName: products.displayName,
        brand: products.brand,
        slug: products.slug,
        thumbnailUrl: products.thumbnailUrl,
        priceCents: products.priceCents,
        unitPriceCents: products.unitPriceCents,
        unitName: products.unitName,
        currency: products.currency,
        isActive: products.isActive,
        categoryId: categories.id,
        categoryName: categories.name,
        postalCode: postalCodes.code,
        lastSeenAt: products.lastSeenAt,
        updatedAt: products.updatedAt,
      })
      .from(products)
      .innerJoin(postalCodes, eq(products.postalCodeId, postalCodes.id))
      .leftJoin(categories, eq(products.categoryId, categories.id))
      .where(where)
      .orderBy(asc(products.name))
      .limit(limit)
      .offset(offset);

    const [totalRow] = await this.db
      .select({
        total: count(),
      })
      .from(products)
      .innerJoin(postalCodes, eq(products.postalCodeId, postalCodes.id))
      .where(where);

    const total = Number(totalRow?.total ?? 0);

    return {
      data: items.map((item) => ({
        ...item,
        price: this.centsToEuros(item.priceCents),
        unitPrice:
          item.unitPriceCents === null
            ? null
            : this.centsToEuros(item.unitPriceCents),
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string) {
    const [product] = await this.db
      .select({
        id: products.id,
        externalId: products.externalId,
        name: products.name,
        displayName: products.displayName,
        brand: products.brand,
        slug: products.slug,
        thumbnailUrl: products.thumbnailUrl,
        priceCents: products.priceCents,
        unitPriceCents: products.unitPriceCents,
        unitName: products.unitName,
        currency: products.currency,
        isActive: products.isActive,
        categoryId: categories.id,
        categoryName: categories.name,
        postalCode: postalCodes.code,
        rawData: products.rawData,
        lastSeenAt: products.lastSeenAt,
        createdAt: products.createdAt,
        updatedAt: products.updatedAt,
      })
      .from(products)
      .innerJoin(postalCodes, eq(products.postalCodeId, postalCodes.id))
      .leftJoin(categories, eq(products.categoryId, categories.id))
      .where(eq(products.id, id))
      .limit(1);

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    return {
      ...product,
      price: this.centsToEuros(product.priceCents),
      unitPrice:
        product.unitPriceCents === null
          ? null
          : this.centsToEuros(product.unitPriceCents),
    };
  }

  async getPriceHistory(id: string, query: PriceHistoryQueryDto) {
    const conditions: SQL[] = [eq(productPriceHistory.productId, id)];

    if (query.postalCode) {
      conditions.push(eq(postalCodes.code, query.postalCode));
    }

    if (query.from) {
      conditions.push(
        gte(productPriceHistory.recordedAt, new Date(query.from)),
      );
    }

    if (query.to) {
      conditions.push(lte(productPriceHistory.recordedAt, new Date(query.to)));
    }

    const rows = await this.db
      .select({
        productId: products.id,
        name: products.name,
        postalCode: postalCodes.code,
        priceCents: productPriceHistory.priceCents,
        unitPriceCents: productPriceHistory.unitPriceCents,
        currency: productPriceHistory.currency,
        source: productPriceHistory.source,
        recordedAt: productPriceHistory.recordedAt,
      })
      .from(productPriceHistory)
      .innerJoin(products, eq(productPriceHistory.productId, products.id))
      .innerJoin(
        postalCodes,
        eq(productPriceHistory.postalCodeId, postalCodes.id),
      )
      .where(and(...conditions))
      .orderBy(asc(productPriceHistory.recordedAt));

    if (rows.length === 0) {
      const [product] = await this.db
        .select({
          id: products.id,
        })
        .from(products)
        .where(eq(products.id, id))
        .limit(1);

      if (!product) {
        throw new NotFoundException('Product not found');
      }
    }

    return {
      productId: id,
      history: rows.map((row) => ({
        productId: row.productId,
        name: row.name,
        postalCode: row.postalCode,
        priceCents: row.priceCents,
        price: this.centsToEuros(row.priceCents),
        unitPriceCents: row.unitPriceCents,
        unitPrice:
          row.unitPriceCents === null
            ? null
            : this.centsToEuros(row.unitPriceCents),
        currency: row.currency,
        source: row.source,
        recordedAt: row.recordedAt,
      })),
    };
  }

  async getPriceSummary(id: string) {
    const rows = await this.getPriceHistory(id, {});

    const prices = rows.history.map((item) => item.priceCents);

    if (prices.length === 0) {
      return {
        productId: id,
        currentPrice: null,
        minPrice: null,
        maxPrice: null,
        averagePrice: null,
        variationPercent: null,
      };
    }

    const firstPrice = prices[0];
    const lastPrice = prices[prices.length - 1];

    const minPrice = Math.min(...prices);
    const maxPrice = Math.max(...prices);
    const averagePrice = Math.round(
      prices.reduce((sum, price) => sum + price, 0) / prices.length,
    );

    return {
      productId: id,
      currentPrice: this.centsToEuros(lastPrice),
      minPrice: this.centsToEuros(minPrice),
      maxPrice: this.centsToEuros(maxPrice),
      averagePrice: this.centsToEuros(averagePrice),
      variationPercent:
        firstPrice === 0
          ? null
          : Number((((lastPrice - firstPrice) / firstPrice) * 100).toFixed(2)),
    };
  }

  private centsToEuros(cents: number): number {
    return Number((cents / 100).toFixed(2));
  }
}
