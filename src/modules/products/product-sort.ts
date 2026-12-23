export const PRODUCT_SORTS = ['newest', 'price_asc', 'price_desc'] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

export interface ProductSortSpec {
  column: 'p.createdAt' | 'p.priceAmount';
  direction: 'ASC' | 'DESC';
}

export const PRODUCT_SORT_SPECS: Record<ProductSort, ProductSortSpec> = {
  newest: { column: 'p.createdAt', direction: 'DESC' },
  price_asc: { column: 'p.priceAmount', direction: 'ASC' },
  price_desc: { column: 'p.priceAmount', direction: 'DESC' },
};
