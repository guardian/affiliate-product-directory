import type { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { NoSuchKey } from '@aws-sdk/client-s3';
import type { OutOfStockFile } from '@common/out-of-stock';
import { S3Service } from '@common/s3-service';
import { jest } from '@jest/globals';
import { getOutOfStockProducts, readOutOfStockFile } from './out-of-stock';
import type { GetArticlesForProduct } from './price-reports';

const kettle = 'https://shop.example/kettle';
const toaster = 'https://shop.example/toaster';
const blender = 'https://shop.example/blender';

const product = (productMerchantUrl: string) => ({
	productMerchantUrl,
	region: 'GB' as const,
	price: 20,
	currency: 'GBP',
	updatedAt: 1_000,
});

const file = (...urls: string[]): OutOfStockFile => ({
	products: urls.map(product),
	readAt: 500,
});

describe('readOutOfStockFile', () => {
	const send = jest.fn<(command: GetObjectCommand) => Promise<unknown>>();
	const read = readOutOfStockFile(
		'CODE',
		new S3Service({ send } as unknown as S3Client),
	);
	const body = (content: string) => ({
		Body: { transformToString: () => Promise.resolve(content) },
	});

	beforeEach(() => {
		send.mockReset();
	});

	it("reads the stage's file from the report bucket", async () => {
		send.mockResolvedValue(body(JSON.stringify(file(kettle))));

		expect(await read()).toEqual(file(kettle));
		expect(send.mock.calls[0]?.[0].input).toEqual({
			Bucket: 'affiliate-price-report-bucket',
			Key: 'out-of-stock/CODE.json',
		});
	});

	it("is undefined when the file hasn't been written yet", async () => {
		send.mockRejectedValue(
			new NoSuchKey({
				message: 'The specified key does not exist.',
				$metadata: {},
			}),
		);

		expect(await read()).toBeUndefined();
	});

	it("throws when the file can't be read", async () => {
		send.mockRejectedValue(new Error('Access Denied'));

		await expect(read()).rejects.toThrow('Access Denied');
	});

	it("throws when the file isn't the out of stock products", async () => {
		send.mockResolvedValue(body(JSON.stringify({ products: 'none' })));

		await expect(read()).rejects.toThrow();
	});
});

describe('getOutOfStockProducts', () => {
	let time = 0;
	const now = () => time;
	const minute = 60 * 1000;

	const getArticlesForProduct = jest.fn<GetArticlesForProduct>((url) =>
		Promise.resolve(
			url === toaster
				? [
						{ articleUrl: 'thefilter/toasters', composerUrl: 'https://c/1' },
						{ articleUrl: 'thefilter/kitchen' },
					]
				: url === blender
					? [{ articleUrl: 'thefilter/kitchen' }]
					: [],
		),
	);

	beforeEach(() => {
		time = 0;
		getArticlesForProduct.mockClear();
		jest.spyOn(console, 'error').mockImplementation(() => undefined);
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	it('returns the products with their articles, those in the most articles first, as of when the table was read', async () => {
		const readFile = () => Promise.resolve(file(kettle, toaster, blender));
		time = 10 * minute;

		expect(
			await getOutOfStockProducts(readFile, getArticlesForProduct, now)(),
		).toEqual({
			products: [toaster, blender, kettle].map(product),
			articlesByProduct: {
				[toaster]: ['thefilter/toasters', 'thefilter/kitchen'],
				[blender]: ['thefilter/kitchen'],
				[kettle]: [],
			},
			composerUrls: { 'thefilter/toasters': 'https://c/1' },
			readAt: 500,
		});
	});

	it("is notGenerated when the file hasn't been written yet, and tries again next time", async () => {
		const readFile = jest
			.fn<() => Promise<OutOfStockFile | undefined>>()
			.mockResolvedValueOnce(undefined)
			.mockResolvedValue(file(kettle));
		const getOutOfStock = getOutOfStockProducts(
			readFile,
			getArticlesForProduct,
			now,
		);

		expect(await getOutOfStock()).toBe('not-generated');
		expect(await getOutOfStock()).toMatchObject({
			products: [product(kettle)],
		});
	});

	it('keeps a read for 5 minutes', async () => {
		const readFile = jest.fn(() => Promise.resolve(file(kettle)));
		const getOutOfStock = getOutOfStockProducts(
			readFile,
			getArticlesForProduct,
			now,
		);

		await getOutOfStock();
		time = 4 * minute;
		await getOutOfStock();
		expect(readFile).toHaveBeenCalledTimes(1);
		expect(getArticlesForProduct).toHaveBeenCalledTimes(1);

		time = 5 * minute;
		await getOutOfStock();
		expect(readFile).toHaveBeenCalledTimes(2);
	});

	it("sends the products without their articles if those can't be read, and tries again next time", async () => {
		const readFile = jest.fn(() => Promise.resolve(file(kettle)));
		const failing = jest.fn<GetArticlesForProduct>(() =>
			Promise.reject(new Error('DynamoDB is down')),
		);
		const getOutOfStock = getOutOfStockProducts(readFile, failing, now);

		const result = await getOutOfStock();
		expect(result).toMatchObject({ products: [product(kettle)] });
		expect(result).not.toHaveProperty('articlesByProduct');

		await getOutOfStock();
		expect(readFile).toHaveBeenCalledTimes(2);
	});

	it("sends the last read if the file can't be read, or nothing without one", async () => {
		const readFile = jest
			.fn<() => Promise<OutOfStockFile | undefined>>()
			.mockResolvedValueOnce(file(kettle))
			.mockRejectedValue(new Error('S3 is down'));
		const getOutOfStock = getOutOfStockProducts(
			readFile,
			getArticlesForProduct,
			now,
		);

		const first = await getOutOfStock();
		time = 20 * minute;
		expect(await getOutOfStock()).toBe(first);

		const failing = getOutOfStockProducts(
			() => Promise.reject(new Error('S3 is down')),
			getArticlesForProduct,
			now,
		);
		expect(await failing()).toBeUndefined();
	});
});
