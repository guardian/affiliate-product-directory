import type { Product } from '@common/models';
import { jest } from '@jest/globals';
import { getOutOfStockProducts } from './out-of-stock';
import type { GetArticlesForProduct } from './price-reports';

const product = (productMerchantUrl: string): Product => ({
	productMerchantUrl,
	region: 'GB',
	price: 20,
	currency: 'GBP',
	availability: 'out-of-stock',
	updatedAt: 1_000,
	updatedBy: 'skimlinks',
});

const kettle = 'https://shop.example/kettle';
const toaster = 'https://shop.example/toaster';
const blender = 'https://shop.example/blender';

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

	it('returns the products with their articles, those in the most articles first', async () => {
		const scan = () =>
			Promise.resolve([product(kettle), product(toaster), product(blender)]);

		expect(
			await getOutOfStockProducts(scan, getArticlesForProduct, now)(),
		).toEqual({
			products: [toaster, blender, kettle].map((productMerchantUrl) => ({
				productMerchantUrl,
				region: 'GB',
				price: 20,
				currency: 'GBP',
				updatedAt: 1_000,
			})),
			articlesByProduct: {
				[toaster]: ['thefilter/toasters', 'thefilter/kitchen'],
				[blender]: ['thefilter/kitchen'],
				[kettle]: [],
			},
			composerUrls: { 'thefilter/toasters': 'https://c/1' },
			readAt: 0,
		});
	});

	it('keeps a read for 15 minutes', async () => {
		const scan = jest.fn(() => Promise.resolve([product(kettle)]));
		const getOutOfStock = getOutOfStockProducts(
			scan,
			getArticlesForProduct,
			now,
		);

		await getOutOfStock();
		time = 14 * minute;
		await getOutOfStock();
		expect(scan).toHaveBeenCalledTimes(1);

		time = 15 * minute;
		await getOutOfStock();
		expect(scan).toHaveBeenCalledTimes(2);
	});

	it("sends the products without their articles if those can't be read, and tries again next time", async () => {
		const scan = jest.fn(() => Promise.resolve([product(kettle)]));
		const failing = jest.fn<GetArticlesForProduct>(() =>
			Promise.reject(new Error('DynamoDB is down')),
		);
		const getOutOfStock = getOutOfStockProducts(scan, failing, now);

		const result = await getOutOfStock();
		expect(result?.products).toHaveLength(1);
		expect(result?.articlesByProduct).toBeUndefined();

		await getOutOfStock();
		expect(scan).toHaveBeenCalledTimes(2);
	});

	it("sends the last read if the table can't be read, or nothing without one", async () => {
		const scan = jest
			.fn<() => Promise<Product[]>>()
			.mockResolvedValueOnce([product(kettle)])
			.mockRejectedValue(new Error('DynamoDB is down'));
		const getOutOfStock = getOutOfStockProducts(
			scan,
			getArticlesForProduct,
			now,
		);

		const first = await getOutOfStock();
		time = 20 * minute;
		expect(await getOutOfStock()).toBe(first);

		const failing = getOutOfStockProducts(
			() => Promise.reject(new Error('DynamoDB is down')),
			getArticlesForProduct,
			now,
		);
		expect(await failing()).toBeUndefined();
	});
});
