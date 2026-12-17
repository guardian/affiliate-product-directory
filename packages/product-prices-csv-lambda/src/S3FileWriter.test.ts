import type { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { S3Service } from '@common/s3-service';
import { jest } from '@jest/globals';
import { buildProduct } from '../../mocks/ProductFixtures';
import type * as S3FileWriterModule from './S3FileWriter';
import '@mocks/ConfigMock';

let S3FileWriter: typeof S3FileWriterModule.S3FileWriter;

beforeAll(async () => {
	({ S3FileWriter } = await import('./S3FileWriter'));
});

function fileWriter() {
	return new S3FileWriter();
}

describe('convertProductsToCsv', () => {
	it('creates a CSV string listing url and prices', () => {
		const products = [
			buildProduct({
				productMerchantUrl: 'amazon.com',
				currency: 'USD',
			}),
			buildProduct({
				productMerchantUrl: 'argos.com',
				currency: 'GBP',
			}),
		];
		const result = fileWriter().convertProductsToCsv(products);
		expect(result).toEqual(`amazon.com,$,9.99
argos.com,£,9.99`);
	});
});

describe('writeProductsToS3File', () => {
	const s3Send = jest.fn<(command: PutObjectCommand) => Promise<unknown>>();

	function fileWriterWithFakeS3() {
		return new S3FileWriter(
			new S3Service({ send: s3Send } as unknown as S3Client),
		);
	}

	const pricedInThisRun = buildProduct({
		productMerchantUrl: 'https://amazon.com/dp/1',
		currency: 'USD',
	});
	// Still has the price an earlier run gave it.
	const pricedEarlier = buildProduct({
		productMerchantUrl: 'https://argos.co.uk/product/2',
		price: 24.5,
		updatedAt: 1760000000000,
	});
	const products = [pricedInThisRun, pricedEarlier];

	beforeEach(() => {
		s3Send.mockReset();
		s3Send.mockResolvedValue({});
	});

	it('writes every product as CSV', async () => {
		await fileWriterWithFakeS3().writeProductsToS3File(products);

		expect(s3Send).toHaveBeenCalledTimes(1);
		expect(s3Send.mock.calls[0]?.[0].input).toMatchObject({
			Key: 'TEST/affiliates/product-prices.csv',
			Body: `https://amazon.com/dp/1,$,9.99
https://argos.co.uk/product/2,£,24.5`,
		});
	});

	it('fails when the CSV cannot be written', async () => {
		s3Send.mockRejectedValueOnce(new Error('S3 is unavailable'));

		await expect(
			fileWriterWithFakeS3().writeProductsToS3File(products),
		).rejects.toThrow('S3 is unavailable');
	});
});

describe('writeOutOfStockToS3File', () => {
	const s3Send = jest.fn<(command: PutObjectCommand) => Promise<unknown>>();

	beforeEach(() => {
		s3Send.mockReset();
		s3Send.mockResolvedValue({});
	});

	it("writes the products as JSON to the report bucket, outside the stage's reports", async () => {
		const file = {
			products: [
				{
					productMerchantUrl: 'https://argos.co.uk/product/2',
					region: 'GB' as const,
					price: 24.5,
					currency: 'GBP',
					updatedAt: 1760000000000,
				},
			],
			readAt: 1765000000000,
		};

		await new S3FileWriter(
			new S3Service({ send: s3Send } as unknown as S3Client),
		).writeOutOfStockToS3File(file);

		expect(s3Send).toHaveBeenCalledTimes(1);
		const input = s3Send.mock.calls[0]?.[0].input;
		expect(input).toMatchObject({
			Bucket: 'test-report-bucket',
			Key: 'out-of-stock/TEST.json',
			ContentType: 'application/json',
		});
		expect(JSON.parse(input?.Body as string)).toEqual(file);
	});
});
