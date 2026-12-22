import { getBucketName, getConfig } from '@common/config';
import { getCurrencySymbol } from '@common/currency';
import type { PricedProduct } from '@common/models';
import { S3Service } from '@common/s3-service';

const PRODUCT_PRICES_FILE_KEY = 'affiliates/product-prices.csv' as const;
const { stage } = getConfig();
const pathToBucket = getBucketName();

function formatCsvProduct({
	productMerchantUrl,
	currency,
	price,
}: PricedProduct): string {
	return `${productMerchantUrl},${getCurrencySymbol(currency)},${price}`;
}

/** Writes the prices CSV the prices CSV lambda builds from the pricing table. */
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
}
