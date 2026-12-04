import {
	GetObjectCommand,
	ListObjectsV2Command,
	S3Client,
} from '@aws-sdk/client-s3';
import type { PriceReport, QueryRecord } from '@common/price-report';
import { QueryRecordSchema } from '@common/price-report';

const bucket = 'affiliate-price-report-bucket';
const cacheMs = 60 * 60 * 1000;

/**
 * Reads the Report JSON file from S3, keeping them for an hour, as the file only changes
 * once a day. Undefined if they can't be read, which is tried again on the next request.
 */
export const getPriceReport = (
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
				new GetObjectCommand({ Bucket: bucket, Key: key }),
			);
			const content = await response.Body?.transformToString();
			if (!content) {
				return undefined;
			}

			const records = JSON.parse(content) as QueryRecord[];
			const parsedRecords = records.map((record) =>
				QueryRecordSchema.parse(record),
			);

			const report: PriceReport = {
				date: new Date(),
				records: parsedRecords,
			};

			cached.set(key, { report, readAt: now() });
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

/**
 * Return a function that lists all price report files in the S3 bucket
 * Cached for one hour
 */
export const listPriceReports = (
	s3Client = new S3Client({ region: 'eu-west-1' }),
	bucketName = bucket,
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
			const keys = new Set(
				(response.Contents ?? []).map((object) => ({
					key: object.Key ?? '',
					size: object.Size,
					modified: object.LastModified,
				})),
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
