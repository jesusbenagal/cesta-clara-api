export type CatalogSyncResult = {
  jobId: string;
  postalCode: string;
  status: 'success' | 'failed';
  isPartial: boolean;
  totalCategories: number;
  totalProducts: number;
  insertedProducts: number;
  updatedProducts: number;
  deactivatedProducts: number;
  skippedProducts: number;
  failedCategoriesCount: number;
  failedCategories: {
    externalId: string;
    name: string;
    errorMessage: string;
  }[];
  startedAt: Date;
  finishedAt: Date;
};
