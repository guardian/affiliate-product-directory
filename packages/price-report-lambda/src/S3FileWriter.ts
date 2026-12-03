import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getBucketName, getConfig } from '@common/config';
import type { QueryRecord } from './query';

const PRODUCT_PRICES_FILE_KEY = 'affiliates/price-report' as const;
const { stage } = getConfig();
const pathToBucket = getBucketName();

export class S3FileWriter {
	constructor(private readonly s3Client = new S3Client({})) {}

	private async writeToS3File({
		bucket,
		key,
		content,
	}: {
		bucket: string;
		key: string;
		content: string;
	}): Promise<void> {
		await this.s3Client.send(
			new PutObjectCommand({
				Bucket: bucket,
				Key: key,
				Body: content,
			}),
		);
	}

	private convertRecordsToJson(records: QueryRecord[]): string {
		return JSON.stringify(records, null, 2);
	}

	public async writeRecordsToS3File(records: QueryRecord[]) {
		// format DD-MM-YYYY, dashes to avoid confusing S3 file system
		const date = new Date().toLocaleDateString('en-GB').replaceAll('/', '-');
		const fileName = `${stage}/${PRODUCT_PRICES_FILE_KEY}/${date}.json`;

		await this.writeToS3File({
			bucket: pathToBucket,
			key: fileName,
			content: this.convertRecordsToJson(records),
		});
		console.log(`Wrote report to ${fileName}`);
	}
}
