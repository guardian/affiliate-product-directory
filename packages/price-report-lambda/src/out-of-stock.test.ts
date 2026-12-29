import type { Product } from '@common/models';
import type { OutOfStockFile } from '@common/out-of-stock';
import { jest } from '@jest/globals';
import { buildProduct } from '@mocks/ProductFixtures';
import { publishOutOfStock } from './out-of-stock';

describe('publishOutOfStock', () => {
	const write = jest.fn<(file: OutOfStockFile) => Promise<void>>();
	const readAt = 1765000000000;

	beforeEach(() => {
		write.mockReset();
		write.mockResolvedValue();
		jest.spyOn(console, 'log').mockImplementation(() => {});
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	it('writes every product still in the directory that is out of stock, with when the table was read', async () => {
		const outOfStock = buildProduct({
			productMerchantUrl: 'https://www.argos.co.uk/product/1',
			availability: 'out-of-stock',
			updatedAt: 1760000000000,
		});
		const inStock = buildProduct({ availability: 'in-stock' });
		const preOrder = buildProduct({ availability: 'pre-order' });
		// Its price provider doesn't report stock.
		const unknown = buildProduct();
		const removed = buildProduct({
			availability: 'out-of-stock',
			removed: 'true',
			removedAt: 1,
		});
		// Out of stock without a price, as a preview can leave it.
		const neverPriced: Product = {
			productMerchantUrl: 'https://www.argos.co.uk/product/2',
			region: 'US',
			availability: 'out-of-stock',
		};

		await publishOutOfStock(
			() =>
				Promise.resolve([
					outOfStock,
					inStock,
					preOrder,
					unknown,
					removed,
					neverPriced,
				]),
			write,
			() => readAt,
		);

		expect(write).toHaveBeenCalledTimes(1);
		expect(write).toHaveBeenCalledWith({
			products: [
				{
					productMerchantUrl: 'https://www.argos.co.uk/product/1',
					region: 'GB',
					price: 9.99,
					currency: 'GBP',
					updatedAt: 1760000000000,
				},
				{
					productMerchantUrl: 'https://www.argos.co.uk/product/2',
					region: 'US',
					price: undefined,
					currency: undefined,
					updatedAt: undefined,
				},
			],
			readAt,
		});
	});

	it('writes no products when none are out of stock', async () => {
		await publishOutOfStock(
			() => Promise.resolve([buildProduct()]),
			write,
			() => readAt,
		);

		expect(write).toHaveBeenCalledWith({ products: [], readAt });
	});

	it('fails without writing when the table cannot be read', async () => {
		await expect(
			publishOutOfStock(
				() => Promise.reject(new Error('DynamoDB is unavailable')),
				write,
			),
		).rejects.toThrow('DynamoDB is unavailable');
		expect(write).not.toHaveBeenCalled();
	});

	it('fails when the file cannot be written', async () => {
		write.mockRejectedValue(new Error('S3 is unavailable'));

		await expect(
			publishOutOfStock(() => Promise.resolve([]), write),
		).rejects.toThrow('S3 is unavailable');
	});
});
