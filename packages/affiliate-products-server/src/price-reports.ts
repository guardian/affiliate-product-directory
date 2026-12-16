import {
	GetObjectCommand,
	ListObjectsV2Command,
	S3Client,
} from '@aws-sdk/client-s3';
import { chunk } from '@common/chunk';
import type { DynamoService } from '@common/database-service';
import type { PriceReport, QueryRecord } from '@common/price-report';
import { QueryRecordSchema, reportKeyDate } from '@common/price-report';
import { getComposerBaseUrl } from './capi';

/** The price reports, and the out of stock products the prices CSV lambda writes. */
export const reportBucket = 'affiliate-price-report-bucket';
const cacheMs = 60 * 60 * 1000;

// How many products' articles are queried at once, so a long report doesn't send them all together.
const articleQueryBatchSize = 25;

/** An article a product is in: its CAPI ID, and its Composer URL if it has one. */
export type ReportArticle = { articleUrl: string; composerUrl?: string };

export type GetArticlesForProduct = (
	productMerchantUrl: string,
) => Promise<ReportArticle[]>;

/** The articles a product is in, from the product-article table, with links to them in the stage's Composer. */
export const articlesForProduct = (
	dynamoService: DynamoService,
	stage: string,
): GetArticlesForProduct => {
	const composerBaseUrl = getComposerBaseUrl(stage);
	return async (productMerchantUrl) =>
		(await dynamoService.getArticleProductsForProduct(productMerchantUrl)).map(
			({ articleUrl, composerArticleId }) => ({
				articleUrl,
				// The table has an empty ID for an article whose Composer ID it wasn't sent.
				composerUrl: composerArticleId
					? `${composerBaseUrl}/content/${composerArticleId}`
					: undefined,
			}),
		);
};

/**
 * The articles each product is in, by productMerchantUrl, and their Composer URLs.
 * Undefined if they can't be read.
 */
export const readArticles = async (
	productUrls: string[],
	getArticlesForProduct: GetArticlesForProduct,
): Promise<
	Required<Pick<PriceReport, 'articlesByProduct' | 'composerUrls'>> | undefined
> => {
	const urls = [...new Set(productUrls)];
	try {
		const articlesByProduct: Record<string, string[]> = {};
		const composerUrls: Record<string, string> = {};
		for (const batch of chunk(urls, articleQueryBatchSize)) {
			const results = await Promise.all(batch.map(getArticlesForProduct));
			batch.forEach((url, index) => {
				const articles = results[index] ?? [];
				articlesByProduct[url] = articles.map(({ articleUrl }) => articleUrl);
				for (const { articleUrl, composerUrl } of articles) {
					if (composerUrl) {
						composerUrls[articleUrl] = composerUrl;
					}
				}
			});
		}
		return { articlesByProduct, composerUrls };
	} catch (error) {
		console.error("Error reading products' articles:", error);
		return undefined;
	}
};

/**
 * Reads the Report JSON file from S3, with the articles its products are in, keeping them for
 * an hour, as the file only changes once a day. Undefined if the file can't be read, which
 * is tried again on the next request. If the articles can't be read, the report is sent
 * without them and isn't kept, so they're tried again too.
 */
export const getPriceReport = (
	getArticlesForProduct: GetArticlesForProduct,
	s3Client = new S3Client({ region: 'eu-west-1' }),
	now = Date.now,
) => {
	const cached: Map<string, { report: PriceReport; readAt: number }> =
		new Map();

	return async (key: string): Promise<PriceReport | undefined> => {
		const cachedReport = cached.get(key);
		if (cachedReport && now() - cachedReport.readAt < cacheMs) {
			return cachedReport.report;
		}

		try {
			const response = await s3Client.send(
				new GetObjectCommand({ Bucket: reportBucket, Key: key }),
			);
			const content = await response.Body?.transformToString();
			if (!content) {
				return undefined;
			}

			const records = JSON.parse(content) as QueryRecord[];
			const parsedRecords = records.map((record) =>
				QueryRecordSchema.parse(record),
			);

			const articles = await readArticles(
				parsedRecords.map((record) => record.productMerchantUrl),
				getArticlesForProduct,
			);

			const report: PriceReport = {
				date: new Date(),
				records: parsedRecords,
				...articles,
			};

			if (articles) {
				cached.set(key, { report, readAt: now() });
			}
			return report;
		} catch (error) {
			console.error('Error reading price report:', error);
			const cachedReport = cached.get(key);
			return cachedReport?.report;
		}
	};
};

export type GetPriceReport = ReturnType<typeof getPriceReport>;

type PriceReportFile = {
	key: string;
	size?: number;
	modified?: Date;
};

/** The date a file is sorted by: the one in its key, or when it was written if there isn't one. */
const sortDate = (file: PriceReportFile) =>
	reportKeyDate(file.key) ?? file.modified?.toISOString() ?? '';

/**
 * Return a function that lists all price report files in the S3 bucket
 * Cached for one hour
 */
export const listPriceReports = (
	s3Client = new S3Client({ region: 'eu-west-1' }),
	bucketName = reportBucket,
	now = Date.now,
) => {
	let cached: { keys: Set<PriceReportFile>; readAt: number } | undefined;

	return async (stage: string): Promise<Set<PriceReportFile> | undefined> => {
		if (cached && now() - cached.readAt < cacheMs) {
			return cached.keys;
		}

		try {
			const response = await s3Client.send(
				new ListObjectsV2Command({ Bucket: bucketName, Prefix: `${stage}/` }),
			);
			// Newest first. S3 lists the keys alphabetically, which puts them in order of the day
			// of the month in their dates.
			const keys = new Set(
				(response.Contents ?? [])
					.map((object) => ({
						key: object.Key ?? '',
						size: object.Size,
						modified: object.LastModified,
					}))
					.sort((a, b) => sortDate(b).localeCompare(sortDate(a))),
			);
			cached = { keys, readAt: now() };
			return keys;
		} catch (error) {
			console.error('Error listing files from S3:', error);
			return cached?.keys;
		}
	};
};

export type ListPriceReports = ReturnType<typeof listPriceReports>;
