export type CatalogSyncResult = {
  jobId: string;
  postalCode: string;
  status: 'success' | 'failed';
  totalCategories: number;
  totalProducts: number;
  insertedProducts: number;
  updatedProducts: number;
  deactivatedProducts: number;
  skippedProducts: number;
  startedAt: Date;
  finishedAt: Date;
};
