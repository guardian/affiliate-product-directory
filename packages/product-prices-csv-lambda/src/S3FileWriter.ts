import { getBucketName, getConfig, getReportBucketName } from '@common/config';
import { getCurrencySymbol } from '@common/currency';
import type { PricedProduct } from '@common/models';
import type { OutOfStockFile } from '@common/out-of-stock';
import { outOfStockFileKey } from '@common/out-of-stock';
import { S3Service } from '@common/s3-service';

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

/** Writes the files the prices CSV lambda builds from the pricing table. */
export class S3FileWriter {
	constructor(private readonly s3 = new S3Service()) {}

	public convertProductsToCsv(products: PricedProduct[]): string {
		return products.map(formatCsvProduct).join('\n');
	}

	public async writeProductsToS3File(products: PricedProduct[]) {
		await this.s3.putObject({
			bucket: pathToBucket,
			key: `${stage}/${PRODUCT_PRICES_FILE_KEY}`,
			content: this.convertProductsToCsv(products),
		});
	}

	/** Writes the out of stock products to the report bucket, where the tool reads them. */
	public async writeOutOfStockToS3File(file: OutOfStockFile) {
		await this.s3.putObject({
			bucket: reportBucket,
			key: outOfStockFileKey(stage),
			content: JSON.stringify(file),
			contentType: 'application/json',
		});
	}
}
