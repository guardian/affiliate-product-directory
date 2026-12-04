import {
	GetObjectCommand,
	ListObjectsV2Command,
	S3Client,
} from '@aws-sdk/client-s3';

// The merchants Skimlinks supports, written each day by skimlinks-lambda. frontend reads
// the same file to decide which links in an article to send through Skimlinks.
const bucket = 'affiliate-price-report-bucket';
// const key = 'skimlinks/skimlinks-domains.csv';

const cacheMs = 60 * 60 * 1000;

/**
 * Reads the Report JSON files from S3, keeping them for an hour, as the file only changes
 * once a day. Undefined if they can't be read, which is tried again on the next request.
 */
export const getPriceReports = (
	s3Client = new S3Client({ region: 'eu-west-1' }),
	now = Date.now,
) => {
	let cached: { domains: Set<string>; readAt: number } | undefined;

	return async () => {
		if (cached && now() - cached.readAt < cacheMs) {
			return cached.domains;
		}
		try {
			const response = await s3Client.send(
				new GetObjectCommand({ Bucket: bucket, Key: key }),
			);
			return (await response.Body?.transformToString()) ?? '';
		} catch (error) {
			console.error(error);
			// Older domains are better than none.
			return cached?.domains;
		}
	};
};

/**
 * Lists all price report files in the S3 bucket.
 */
export const listPriceReports = async (
	s3Client = new S3Client({ region: 'eu-west-1' }),
	bucketName = bucket,
): Promise<Array<{ key: string; size?: number; modified?: Date }>> => {
	try {
		const response = await s3Client.send(
			new ListObjectsV2Command({ Bucket: bucketName }),
		);
		return (response.Contents ?? []).map((object) => ({
			key: object.Key ?? '',
			size: object.Size,
			modified: object.LastModified,
		}));
	} catch (error) {
		console.error('Error listing files from S3:', error);
		return [];
	}
};
