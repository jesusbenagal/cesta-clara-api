import { Injectable } from '@nestjs/common';

import {
  MercadonaCategoriesResponse,
  MercadonaCategory,
  MercadonaProductSummary,
} from './mercadona.types';
import {
  MercadonaCategoryCandidate,
  MercadonaMappedCategoryResult,
  MercadonaProductCandidate,
} from './mercadona-normalized.types';

type ProductWithCategory = {
  product: MercadonaProductSummary;
  categoryExternalId: string;
};

@Injectable()
export class MercadonaMapper {
  mapCategoriesResponse(
    response: MercadonaCategoriesResponse | MercadonaCategory[],
  ): MercadonaCategoryCandidate[] {
    const rootCategories = this.extractRootCategories(response);

    return this.flattenCategories(rootCategories);
  }

  mapCategoryWithProducts(
    category: MercadonaCategory,
  ): MercadonaMappedCategoryResult {
    const categories = this.flattenCategories([category]);

    const productsWithCategory = this.extractProductsDeep(
      category,
      String(category.id),
    );

    const mappedProducts: MercadonaProductCandidate[] = [];
    let skippedProducts = 0;

    for (const item of productsWithCategory) {
      const mappedProduct = this.mapProduct(
        item.product,
        item.categoryExternalId,
      );

      if (!mappedProduct) {
        skippedProducts += 1;
        continue;
      }

      mappedProducts.push(mappedProduct);
    }

    return {
      categories,
      products: mappedProducts,
      skippedProducts,
    };
  }

  private extractRootCategories(
    response: MercadonaCategoriesResponse | MercadonaCategory[],
  ): MercadonaCategory[] {
    if (Array.isArray(response)) {
      return response;
    }

    if (Array.isArray(response.results)) {
      return response.results;
    }

    const maybeCategories = response['categories'];

    if (Array.isArray(maybeCategories)) {
      return maybeCategories as MercadonaCategory[];
    }

    return [];
  }

  private flattenCategories(
    categories: MercadonaCategory[],
    parentExternalId: string | null = null,
    level = 0,
  ): MercadonaCategoryCandidate[] {
    return categories.flatMap((category, index) => {
      const externalId = String(category.id);

      const currentCategory: MercadonaCategoryCandidate = {
        externalId,
        name: category.name,
        parentExternalId,
        level,
        sortOrder: this.readNumber(category, 'order') ?? index,
        rawData: category,
      };

      const childCategories = this.flattenCategories(
        category.categories ?? [],
        externalId,
        level + 1,
      );

      return [currentCategory, ...childCategories];
    });
  }

  private extractProductsDeep(
    category: MercadonaCategory,
    fallbackCategoryExternalId: string,
  ): ProductWithCategory[] {
    const currentCategoryExternalId = String(
      category.id ?? fallbackCategoryExternalId,
    );

    const currentProducts: ProductWithCategory[] = (
      category.products ?? []
    ).map((product) => ({
      product,
      categoryExternalId: currentCategoryExternalId,
    }));

    const childProducts = (category.categories ?? []).flatMap((childCategory) =>
      this.extractProductsDeep(childCategory, String(childCategory.id)),
    );

    return [...currentProducts, ...childProducts];
  }

  private mapProduct(
    product: MercadonaProductSummary,
    categoryExternalId: string,
  ): MercadonaProductCandidate | null {
    const priceInstructions = this.readRecord(product, 'price_instructions');

    const priceCents = this.toCents(priceInstructions?.['unit_price']);

    if (priceCents === null) {
      return null;
    }

    const externalId = String(product.id);

    const name =
      this.readString(product, 'display_name') ??
      this.readString(product, 'name') ??
      this.readString(product, 'slug') ??
      `Producto ${externalId}`;

    return {
      externalId,
      categoryExternalId,
      name,
      displayName: this.readString(product, 'display_name'),
      brand: this.getBrand(product),
      slug: this.readString(product, 'slug'),
      thumbnailUrl: this.getThumbnailUrl(product),
      priceCents,
      unitPriceCents: this.toCents(priceInstructions?.['bulk_price']),
      unitName:
        this.readString(priceInstructions, 'unit_name') ??
        this.readString(priceInstructions, 'size_format'),
      currency: 'EUR',
      rawData: product,
    };
  }

  private getBrand(product: MercadonaProductSummary): string | null {
    const directBrand = this.readString(product, 'brand');

    if (directBrand) {
      return directBrand;
    }

    const details = this.readRecord(product, 'details');

    return this.readString(details, 'brand');
  }

  private getThumbnailUrl(product: MercadonaProductSummary): string | null {
    const thumbnail = this.readString(product, 'thumbnail');

    if (thumbnail) {
      return thumbnail;
    }

    const photos = product['photos'];

    if (!Array.isArray(photos)) {
      return null;
    }

    for (const photo of photos) {
      if (!this.isRecord(photo)) {
        continue;
      }

      const photoThumbnail =
        this.readString(photo, 'thumbnail') ??
        this.readString(photo, 'regular') ??
        this.readString(photo, 'zoom');

      if (photoThumbnail) {
        return photoThumbnail;
      }
    }

    return null;
  }

  private toCents(value: unknown): number | null {
    if (value === null || value === undefined) {
      return null;
    }

    let numericValue: number;

    if (typeof value === 'number') {
      numericValue = value;
    } else if (typeof value === 'string') {
      const normalizedValue = value.trim().replace(',', '.');

      if (!normalizedValue) {
        return null;
      }

      numericValue = Number(normalizedValue);
    } else {
      return null;
    }

    if (!Number.isFinite(numericValue)) {
      return null;
    }

    return Math.round(numericValue * 100);
  }

  private readString(
    record: Record<string, unknown> | null | undefined,
    key: string,
  ): string | null {
    if (!record) {
      return null;
    }

    const value = record[key];

    if (typeof value !== 'string') {
      return null;
    }

    const trimmedValue = value.trim();

    return trimmedValue.length > 0 ? trimmedValue : null;
  }

  private readRecord(
    record: Record<string, unknown>,
    key: string,
  ): Record<string, unknown> | null {
    const value = record[key];

    return this.isRecord(value) ? value : null;
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  private readNumber(
    record: Record<string, unknown> | null | undefined,
    key: string,
  ): number | null {
    if (!record) {
      return null;
    }

    const value = record[key];

    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }

    return null;
  }
}
