import { getBucketName, getConfig } from '@common/config';
import type { OutOfStockFile } from '@common/out-of-stock';
import { outOfStockFileKey } from '@common/out-of-stock';
import type { QueryRecord } from '@common/price-report';
import { S3Service } from '@common/s3-service';

const { stage } = getConfig();
const pathToBucket = getBucketName();

/** Writes the day's price report and out of stock products, which the tool reads. */
export class S3FileWriter {
	constructor(private readonly s3 = new S3Service()) {}

	private convertRecordsToJson(records: QueryRecord[]): string {
		return JSON.stringify(records, null, 2);
	}

	public async writeRecordsToS3File(records: QueryRecord[]) {
		// format DD-MM-YYYY, dashes to avoid confusing S3 file system
		const date = new Date().toLocaleDateString('en-GB').replaceAll('/', '-');
		const fileName = `${stage}/price-report-${date}.json`;

		await this.s3.putObject({
			bucket: pathToBucket,
			key: fileName,
			content: this.convertRecordsToJson(records),
		});
		console.log(`Wrote report to ${fileName}`);
	}

	/** Outside the stage's folder, as everything there is listed as a price report. */
	public async writeOutOfStockToS3File(file: OutOfStockFile) {
		const key = outOfStockFileKey(stage);
		await this.s3.putObject({
			bucket: pathToBucket,
			key,
			content: JSON.stringify(file),
			contentType: 'application/json',
		});
		console.log(`Wrote out of stock products to ${key}`);
	}
}
