import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getBucketName, getConfig, getReportBucketName } from '@common/config';
import { getCurrencySymbol } from '@common/currency';
import type { PricedProduct } from '@common/models';
import type { OutOfStockFile } from '@common/out-of-stock';
import { outOfStockFileKey } from '@common/out-of-stock';

const PRODUCT_PRICES_FILE_KEY = 'affiliates/product-prices.csv' as const;
const { stage } = getConfig();
const pathToBucket = getBucketName();
const reportBucket = getReportBucketName();

function formatCsvProduct({
	productMerchantUrl,
	currency,
	price,
}: PricedProduct): string {
	return `${productMerchantUrl},${getCurrencySymbol(currency)},${price}`;
}

export class S3FileWriter {
	constructor(private readonly s3Client = new S3Client({})) {}

	async writeToS3File({
		bucket,
		key,
		content,
		contentType,
	}: {
		bucket: string;
		key: string;
		content: string;
		contentType?: string;
	}): Promise<void> {
		await this.s3Client.send(
			new PutObjectCommand({
				Bucket: bucket,
				Key: key,
				Body: content,
				ContentType: contentType,
			}),
		);
	}

	public convertProductsToCsv(products: PricedProduct[]): string {
		return products.map(formatCsvProduct).join('\n');
	}

	public async writeProductsToS3File(products: PricedProduct[]) {
		await this.writeToS3File({
			bucket: pathToBucket,
			key: `${stage}/${PRODUCT_PRICES_FILE_KEY}`,
			content: this.convertProductsToCsv(products),
		});
	}

	/** Writes the out of stock products to the report bucket, where the tool reads them. */
	public async writeOutOfStockToS3File(file: OutOfStockFile) {
		await this.writeToS3File({
			bucket: reportBucket,
			key: outOfStockFileKey(stage),
			content: JSON.stringify(file),
			contentType: 'application/json',
		});
	}
}
