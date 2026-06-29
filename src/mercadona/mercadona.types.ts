export type MercadonaCategory = {
  id: number | string;
  name: string;
  categories?: MercadonaCategory[];
  products?: MercadonaProductSummary[];
  [key: string]: unknown;
};

export type MercadonaCategoriesResponse = {
  count?: number;
  results?: MercadonaCategory[];
  [key: string]: unknown;
};

export type MercadonaProductSummary = {
  id: number | string;
  slug?: string;
  display_name?: string;
  thumbnail?: string;
  price_instructions?: MercadonaPriceInstructions;
  [key: string]: unknown;
};

export type MercadonaProductDetail = {
  id: number | string;
  slug?: string;
  display_name?: string;
  details?: {
    brand?: string;
    [key: string]: unknown;
  };
  price_instructions?: MercadonaPriceInstructions;
  photos?: Array<{
    zoom?: string;
    regular?: string;
    thumbnail?: string;
    perspective?: number;
    [key: string]: unknown;
  }>;
  [key: string]: unknown;
};

export type MercadonaPriceInstructions = {
  iva?: number;
  is_new?: boolean;
  is_pack?: boolean;
  pack_size?: number;
  unit_name?: string;
  unit_size?: number;
  bulk_price?: string;
  unit_price?: string;
  approx_size?: boolean;
  size_format?: string;
  total_units?: number;
  [key: string]: unknown;
};

export type MercadonaPostalCodeChangeResponse = {
  postalCode: string;
  warehouse?: string | null;
  raw: unknown;
};
