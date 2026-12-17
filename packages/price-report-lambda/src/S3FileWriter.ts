import { getBucketName, getConfig } from '@common/config';
import type { QueryRecord } from '@common/price-report';
import { S3Service } from '@common/s3-service';

const { stage } = getConfig();
const pathToBucket = getBucketName();

/** Writes the day's price report, which the tool reads. */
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
}
