import type { OutOfStockFile, OutOfStockProducts } from '@common/out-of-stock';
import {
	outOfStockFileKey,
	OutOfStockFileSchema,
	sortByArticleCount,
} from '@common/out-of-stock';
import { S3Service } from '@common/s3-service';
import type { GetArticlesForProduct } from './price-reports';
import { readArticles, reportBucket } from './price-reports';

// The file is rewritten once a day, but each read also looks up every product's articles,
// which change whenever an article is saved, so a read is only kept for a few minutes.
const cacheMs = 5 * 60 * 1000;

/** Sent instead of the products when the price report lambda hasn't written them yet. */
export const notGenerated = 'not-generated';

/**
 * Reads the out of stock products the price report lambda writes to S3 each day, after the
 * price update. Undefined if the file isn't there yet. Throws if it can't be read.
 */
export const readOutOfStockFile =
	(stage: string, s3 = new S3Service()) =>
	async (): Promise<OutOfStockFile | undefined> => {
		const content = await s3.getObjectText(
			reportBucket,
			outOfStockFileKey(stage),
		);
		return content === undefined
			? undefined
			: OutOfStockFileSchema.parse(JSON.parse(content));
	};

/**
 * Every product the pricing table had as out of stock when the price report lambda last read
 * it, with the articles each is in, which are looked up here, as adding a product to an
 * article doesn't change the pricing table. Kept for 5 minutes.
 *
 * `notGenerated` if the file isn't there yet. If it can't be read, the last read is sent if
 * there is one, or undefined. If the articles can't be read, the products are sent without
 * them and aren't kept, so the articles are tried again on the next request.
 */
export const getOutOfStockProducts = (
	readFile: () => Promise<OutOfStockFile | undefined>,
	getArticlesForProduct: GetArticlesForProduct,
	now = Date.now,
) => {
	let cached: { result: OutOfStockProducts; fetchedAt: number } | undefined;

	return async (): Promise<
		OutOfStockProducts | typeof notGenerated | undefined
	> => {
		if (cached && now() - cached.fetchedAt < cacheMs) {
			return cached.result;
		}

		try {
			const fetchedAt = now();
			const file = await readFile();
			if (!file) {
				return notGenerated;
			}
			const articles = await readArticles(
				file.products.map((product) => product.productMerchantUrl),
				getArticlesForProduct,
			);
			const result: OutOfStockProducts = {
				products: sortByArticleCount(
					file.products,
					articles?.articlesByProduct,
				),
				...articles,
				readAt: file.readAt,
			};
			if (articles) {
				cached = { result, fetchedAt };
			}
			return result;
		} catch (error) {
			console.error('Error reading out of stock products:', error);
			return cached?.result;
		}
	};
};

export type GetOutOfStockProducts = ReturnType<typeof getOutOfStockProducts>;
