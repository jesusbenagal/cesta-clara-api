export type MercadonaCategoryCandidate = {
  externalId: string;
  name: string;
  parentExternalId: string | null;
  level: number;
  sortOrder: number | null;
  rawData: unknown;
};

export type MercadonaProductCandidate = {
  externalId: string;
  categoryExternalId: string;
  name: string;
  displayName: string | null;
  brand: string | null;
  slug: string | null;
  thumbnailUrl: string | null;
  priceCents: number;
  unitPriceCents: number | null;
  unitName: string | null;
  currency: 'EUR';
  rawData: unknown;
};

export type MercadonaMappedCategoryResult = {
  categories: MercadonaCategoryCandidate[];
  products: MercadonaProductCandidate[];
  skippedProducts: number;
};
