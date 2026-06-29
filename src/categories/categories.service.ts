import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, asc, count, eq, inArray, type SQL } from 'drizzle-orm';

import { DRIZZLE } from '../database/database.constants';
import { Database } from '../database/database.types';
import { categories, postalCodes, products } from '../database/schema';
import { CategoryProductsQueryDto } from './dto/category-products-query.dto';
import { ListCategoriesQueryDto } from './dto/list-categories-query.dto';

type CategoryListItem = {
  id: string;
  externalId: string;
  name: string;
  parentExternalId: string | null;
  level: number;
  sortOrder: number | null;
  isActive: boolean;
  postalCode: string;
  lastSeenAt: Date | null;
  updatedAt: Date;
};

type CategoryTreeItem = CategoryListItem & {
  children: CategoryTreeItem[];
};

@Injectable()
export class CategoriesService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly configService: ConfigService,
  ) {}

  async findAll(query: ListCategoriesQueryDto): Promise<CategoryListItem[]> {
    const postalCode =
      query.postalCode ??
      this.configService.getOrThrow<string>('MERCADONA_DEFAULT_POSTAL_CODE');

    const conditions: SQL[] = [eq(postalCodes.code, postalCode)];

    if (query.activeOnly ?? true) {
      conditions.push(eq(categories.isActive, true));
    }

    if (query.level !== undefined) {
      conditions.push(eq(categories.level, query.level));
    }

    return this.db
      .select({
        id: categories.id,
        externalId: categories.externalId,
        name: categories.name,
        parentExternalId: categories.parentExternalId,
        level: categories.level,
        sortOrder: categories.sortOrder,
        isActive: categories.isActive,
        postalCode: postalCodes.code,
        lastSeenAt: categories.lastSeenAt,
        updatedAt: categories.updatedAt,
      })
      .from(categories)
      .innerJoin(postalCodes, eq(categories.postalCodeId, postalCodes.id))
      .where(and(...conditions))
      .orderBy(
        asc(categories.level),
        asc(categories.sortOrder),
        asc(categories.name),
      );
  }

  async findTree(query: ListCategoriesQueryDto): Promise<CategoryTreeItem[]> {
    const treeQuery: ListCategoriesQueryDto = {
      ...query,
      level: undefined,
    };

    const flatCategories = await this.findAll(treeQuery);

    const byParent = new Map<string | null, CategoryListItem[]>();

    for (const category of flatCategories) {
      const key = category.parentExternalId ?? null;
      const current = byParent.get(key) ?? [];

      current.push(category);
      byParent.set(key, current);
    }

    const buildTree = (parentExternalId: string | null): CategoryTreeItem[] => {
      const children = byParent.get(parentExternalId) ?? [];

      return children.map((category): CategoryTreeItem => ({
        ...category,
        children: buildTree(category.externalId),
      }));
    };

    return buildTree(null);
  }
  async findProducts(categoryId: string, query: CategoryProductsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    const postalCode =
      query.postalCode ??
      this.configService.getOrThrow<string>('MERCADONA_DEFAULT_POSTAL_CODE');

    const [category] = await this.db
      .select({
        id: categories.id,
        name: categories.name,
        externalId: categories.externalId,
      })
      .from(categories)
      .innerJoin(postalCodes, eq(categories.postalCodeId, postalCodes.id))
      .where(
        and(eq(categories.id, categoryId), eq(postalCodes.code, postalCode)),
      )
      .limit(1);

    if (!category) {
      throw new NotFoundException('Category not found');
    }

    const categoryIds = await this.getCategoryAndDescendantIds(
      category.id,
      category.externalId,
      postalCode,
    );

    const conditions = [
      inArray(products.categoryId, categoryIds),
      eq(products.isActive, true),
    ];

    const items = await this.db
      .select({
        id: products.id,
        externalId: products.externalId,
        name: products.name,
        displayName: products.displayName,
        thumbnailUrl: products.thumbnailUrl,
        priceCents: products.priceCents,
        unitPriceCents: products.unitPriceCents,
        unitName: products.unitName,
        currency: products.currency,
        isActive: products.isActive,
        updatedAt: products.updatedAt,
      })
      .from(products)
      .where(and(...conditions))
      .orderBy(asc(products.name))
      .limit(limit)
      .offset(offset);

    const [totalRow] = await this.db
      .select({ total: count() })
      .from(products)
      .where(and(...conditions));

    const total = Number(totalRow?.total ?? 0);

    return {
      category,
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

  private centsToEuros(cents: number): number {
    return Number((cents / 100).toFixed(2));
  }

  private async getCategoryAndDescendantIds(
    categoryId: string,
    categoryExternalId: string,
    postalCode: string,
  ): Promise<string[]> {
    const allCategories = await this.db
      .select({
        id: categories.id,
        externalId: categories.externalId,
        parentExternalId: categories.parentExternalId,
      })
      .from(categories)
      .innerJoin(postalCodes, eq(categories.postalCodeId, postalCodes.id))
      .where(
        and(eq(postalCodes.code, postalCode), eq(categories.isActive, true)),
      );

    const result = new Set<string>([categoryId]);

    let currentParentExternalIds = new Set<string>([categoryExternalId]);

    while (currentParentExternalIds.size > 0) {
      const nextParentExternalIds = new Set<string>();

      for (const category of allCategories) {
        if (
          category.parentExternalId &&
          currentParentExternalIds.has(category.parentExternalId)
        ) {
          result.add(category.id);
          nextParentExternalIds.add(category.externalId);
        }
      }

      currentParentExternalIds = nextParentExternalIds;
    }

    return [...result];
  }
}
