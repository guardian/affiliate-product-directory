import type { AttributeValue } from '@aws-sdk/client-dynamodb';

export type Region = 'GB' | 'US';
export const AVAILABILITIES = [
	'in-stock',
	'out-of-stock',
	'pre-order',
] as const;
export type Availability = (typeof AVAILABILITIES)[number];
export const isAvailability = (value: string): value is Availability =>
	AVAILABILITIES.some((availability) => availability === value);
export interface Product {
	productMerchantUrl: string;
	region: Region;
	updatedAt?: number;
	updatedBy?: string;
	removed?: string;
	removedAt?: number;
	// Both are missing until a price provider has priced the product.
	price?: number;
	currency?: string;
	// Missing if the price provider that last priced the product doesn't report stock.
	availability?: Availability;
	expiresAt?: number;
	// 'true' while an editor has stopped the product's price being used in articles: it's left
	// out of the prices CSV, but the price providers keep pricing it. Missing otherwise.
	disabled?: string;
}

export type ArticleProduct = {
	productMerchantUrl: string;
	articleUrl: string;
	composerArticleId?: string;
	removed?: boolean;
};

export type ExtractedDirectoryProduct = {
	pricing: Product;
	article: ArticleProduct;
};

export function getArticleProductFromDynamoRecord(
	raw: Record<string, AttributeValue>,
): ArticleProduct {
	return {
		productMerchantUrl: raw['productMerchantUrl']?.S ?? '',
		articleUrl: raw['articleUrl']?.S ?? '',
		composerArticleId: raw['composerArticleId']?.S,
		removed: raw['removed']?.S === 'true',
	};
}

/** A product that a price provider has priced, in the latest run or an earlier one. */
export type PricedProduct = Product & { price: number; currency: string };
