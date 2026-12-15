import type { Product } from '@common/models';
import type { OutOfStockProducts } from '@common/out-of-stock';
import { sortByArticleCount } from '@common/out-of-stock';
import type { GetArticlesForProduct } from './price-reports';
import { readArticles } from './price-reports';

// Stock changes through the day as products are priced, but scanning the pricing table and
// looking up every product's articles takes a while, so a read is kept for a few minutes.
const cacheMs = 15 * 60 * 1000;

/**
 * Every product the pricing table has as out of stock, with the articles each is in. Kept
 * for 15 minutes. If the table can't be read, the last read is sent if there is one, or
 * undefined. If the articles can't be read, the products are sent without them and aren't
 * kept, so the articles are tried again on the next request.
 */
export const getOutOfStockProducts = (
	scanOutOfStock: () => Promise<Product[]>,
	getArticlesForProduct: GetArticlesForProduct,
	now = Date.now,
) => {
	let cached: OutOfStockProducts | undefined;

	return async (): Promise<OutOfStockProducts | undefined> => {
		if (cached && now() - cached.readAt < cacheMs) {
			return cached;
		}

		try {
			const readAt = now();
			const products = (await scanOutOfStock()).map(
				({ productMerchantUrl, region, price, currency, updatedAt }) => ({
					productMerchantUrl,
					region,
					price,
					currency,
					updatedAt,
				}),
			);
			const articles = await readArticles(
				products.map((product) => product.productMerchantUrl),
				getArticlesForProduct,
			);
			const result: OutOfStockProducts = {
				products: sortByArticleCount(products, articles?.articlesByProduct),
				...articles,
				readAt,
			};
			if (articles) {
				cached = result;
			}
			return result;
		} catch (error) {
			console.error('Error reading out of stock products:', error);
			return cached;
		}
	};
};

export type GetOutOfStockProducts = ReturnType<typeof getOutOfStockProducts>;
