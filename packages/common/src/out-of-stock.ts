import z from 'zod';
import type { Product } from './models';

/** A product the pricing table has as out of stock, as the tool shows it. */
export type OutOfStockProduct = Pick<
	Product,
	'productMerchantUrl' | 'region' | 'price' | 'currency' | 'updatedAt'
>;

/**
 * Where the price report lambda writes the stage's out of stock products, in the report
 * bucket. Not in the stage's folder, as everything there is listed as a price report.
 */
export const outOfStockFileKey = (stage: string) =>
	`out-of-stock/${stage}.json`;

export const OutOfStockFileSchema = z.object({
	products: z.array(
		z.object({
			productMerchantUrl: z.string(),
			region: z.enum(['GB', 'US']),
			price: z.number().optional(),
			currency: z.string().optional(),
			updatedAt: z.number().optional(),
		}),
	),
	/** When the pricing table was read, in milliseconds. */
	readAt: z.number(),
});

/**
 * Every product in the directory that was out of stock when the pricing table was read,
 * as the price report lambda writes them each day after the price update.
 */
export type OutOfStockFile = z.infer<typeof OutOfStockFileSchema>;

/** Whether the product is out of stock and still in the directory. */
export const isOutOfStock = (product: Product): boolean =>
	product.availability === 'out-of-stock' && product.removed !== 'true';

/** Just the fields the tool shows of an out of stock product. */
export const toOutOfStockProduct = ({
	productMerchantUrl,
	region,
	price,
	currency,
	updatedAt,
}: Product): OutOfStockProduct => ({
	productMerchantUrl,
	region,
	price,
	currency,
	updatedAt,
});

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
