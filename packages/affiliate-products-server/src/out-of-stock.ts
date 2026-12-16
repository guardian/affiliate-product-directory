import { GetObjectCommand, NoSuchKey, S3Client } from '@aws-sdk/client-s3';
import type { OutOfStockFile, OutOfStockProducts } from '@common/out-of-stock';
import {
	outOfStockFileKey,
	OutOfStockFileSchema,
	sortByArticleCount,
} from '@common/out-of-stock';
import type { GetArticlesForProduct } from './price-reports';
import { readArticles, reportBucket } from './price-reports';

// The file is rewritten within a minute or so of the pricing table changing, which is
// mostly once a day. Each read also looks up every product's articles, so a read is kept
// for a few minutes rather than repeated on every request.
const cacheMs = 5 * 60 * 1000;

/** Sent instead of the products when the prices CSV lambda hasn't written them yet. */
export const notGenerated = 'not-generated';

/**
 * Reads the out of stock products the prices CSV lambda writes to S3 each time the pricing
 * table changes. Undefined if the file isn't there yet. Throws if it can't be read.
 */
export const readOutOfStockFile =
	(stage: string, s3Client = new S3Client({ region: 'eu-west-1' })) =>
	async (): Promise<OutOfStockFile | undefined> => {
		try {
			const response = await s3Client.send(
				new GetObjectCommand({
					Bucket: reportBucket,
					Key: outOfStockFileKey(stage),
				}),
			);
			const content = await response.Body?.transformToString();
			return OutOfStockFileSchema.parse(JSON.parse(content ?? ''));
		} catch (error) {
			if (error instanceof NoSuchKey) {
				return undefined;
			}
			throw error;
		}
	};

/**
 * Every product the pricing table had as out of stock when the prices CSV lambda last read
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
