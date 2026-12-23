export enum ProductStatus {
  Draft = 'draft',
  Active = 'active',
  Archived = 'archived',
}

export const LISTABLE_PRODUCT_STATUSES = [
  ProductStatus.Active,
  ProductStatus.Archived,
] as const;
export type ListableProductStatus = (typeof LISTABLE_PRODUCT_STATUSES)[number];
