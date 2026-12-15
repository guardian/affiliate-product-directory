import type { Product } from './models';

/** A product the pricing table has as out of stock, as the tool shows it. */
export type OutOfStockProduct = Pick<
	Product,
	'productMerchantUrl' | 'region' | 'price' | 'currency' | 'updatedAt'
>;

/** Every product in the directory that's out of stock now, with the articles they're in. */
export type OutOfStockProducts = {
	/** Those in the most articles first. */
	products: OutOfStockProduct[];
	/**
	 * The articles each product is in, as CAPI IDs, by productMerchantUrl. Left out if the
	 * product-article table couldn't be read.
	 */
	articlesByProduct?: Record<string, string[]>;
	/** The Composer URL of each of those articles that has one, by its CAPI ID. */
	composerUrls?: Record<string, string>;
	/** When the pricing table was read, in milliseconds. */
	readAt: number;
};

/**
 * The products in the most articles first, as those matter most to editors, then by URL.
 * Without the articles, just by URL.
 */
export const sortByArticleCount = (
	products: OutOfStockProduct[],
	articlesByProduct: Record<string, string[]> | undefined,
): OutOfStockProduct[] => {
	const count = (product: OutOfStockProduct) =>
		articlesByProduct?.[product.productMerchantUrl]?.length ?? 0;
	return [...products].sort(
		(a, b) =>
			count(b) - count(a) ||
			a.productMerchantUrl.localeCompare(b.productMerchantUrl),
	);
};
