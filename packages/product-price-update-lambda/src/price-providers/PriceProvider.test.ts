import type { Product } from '@common/models';
import { jest } from '@jest/globals';
import '@mocks/ConfigMock';
import { mockGetParametersFromParameterStore } from '@mocks/ParameterStoreMock';
import { buildProduct } from '@mocks/ProductFixtures';
import type * as PriceProviderModule from './PriceProvider';
import type { PriceRequest } from './PriceProvider';

const enabledKey = '/TEST/test-stack/affiliate-product-directory/test/enabled';

const request = (product: Product): PriceRequest => ({
	product,
	retailerUrl: product.productMerchantUrl,
});

let TestPriceProvider: new () => PriceProviderModule.PriceProvider;
const mockFetchPrices =
	jest.fn<(requests: PriceRequest[]) => Promise<Product[]>>();

beforeAll(async () => {
	const { PriceProvider } = await import('./PriceProvider');

	TestPriceProvider = class extends PriceProvider {
		constructor() {
			super('test');
		}

		protected fetchPrices(requests: PriceRequest[]): Promise<Product[]> {
			return mockFetchPrices(requests);
		}
	};
});

beforeEach(() => {
	jest.clearAllMocks();
	jest.spyOn(console, 'log').mockImplementation(() => {});
	mockFetchPrices.mockImplementation((requests) =>
		Promise.resolve(requests.map(({ product }) => product)),
	);
});

afterEach(() => {
	jest.restoreAllMocks();
});

describe('enabled parameter', () => {
	it('reads the enabled parameter for the provider name', async () => {
		mockGetParametersFromParameterStore.mockResolvedValue({
			[enabledKey]: 'true',
		});

		await new TestPriceProvider().refreshPrices([]);

		expect(mockGetParametersFromParameterStore).toHaveBeenCalledWith([
			enabledKey,
		]);
	});

	it('refreshes prices when enabled is true', async () => {
		mockGetParametersFromParameterStore.mockResolvedValue({
			[enabledKey]: 'true',
		});
		const product = buildProduct();

		await expect(
			new TestPriceProvider().refreshPrices([request(product)]),
		).resolves.toEqual({ updated: [product], notUpdated: [] });
		expect(mockFetchPrices).toHaveBeenCalledWith([request(product)]);
	});

	it('returns the requests fetchPrices did not update as notUpdated', async () => {
		mockGetParametersFromParameterStore.mockResolvedValue({
			[enabledKey]: 'true',
		});
		const priced = buildProduct();
		const unpriced = buildProduct();
		mockFetchPrices.mockResolvedValue([priced]);

		const result = await new TestPriceProvider().refreshPrices([
			request(priced),
			request(unpriced),
		]);

		expect(result.updated).toEqual([priced]);
		expect(result.notUpdated).toHaveLength(1);
		expect(result.notUpdated[0]?.product).toBe(unpriced);
	});

	it.each(['false', 'TRUE', 'yes', ''])(
		'returns every product as notUpdated when enabled is false',
		async (value) => {
			mockGetParametersFromParameterStore.mockResolvedValue({
				[enabledKey]: value,
			});
			const product = buildProduct();

			await expect(
				new TestPriceProvider().refreshPrices([request(product)]),
			).resolves.toEqual({ updated: [], notUpdated: [request(product)] });
			expect(mockFetchPrices).not.toHaveBeenCalled();
			expect(console.log).toHaveBeenCalledWith(
				'test price provider is disabled, skipping 1 products',
			);
		},
	);

	it('treats a failed parameter store read as disabled', async () => {
		mockGetParametersFromParameterStore.mockRejectedValue(
			new Error('Parameters not found or have no value'),
		);

		const product = buildProduct();

		await expect(
			new TestPriceProvider().refreshPrices([request(product)]),
		).resolves.toEqual({ updated: [], notUpdated: [request(product)] });
		expect(mockFetchPrices).not.toHaveBeenCalled();
	});

	it('reads the value once per instance and not across instances', async () => {
		mockGetParametersFromParameterStore.mockResolvedValueOnce({
			[enabledKey]: 'true',
		});
		const first = new TestPriceProvider();
		await first.refreshPrices([]);
		await first.refreshPrices([]);

		mockGetParametersFromParameterStore.mockResolvedValueOnce({
			[enabledKey]: 'false',
		});
		const second = new TestPriceProvider();

		const product = buildProduct();

		await expect(second.refreshPrices([request(product)])).resolves.toEqual({
			updated: [],
			notUpdated: [request(product)],
		});
		expect(mockGetParametersFromParameterStore).toHaveBeenCalledTimes(2);
	});
});

describe('applyUpdate', () => {
	it('drops the expiry of an expired manual price it replaces', () => {
		const product = buildProduct({
			updatedBy: 'manualOverride',
			expiresAt: Date.now() - 60_000,
		});

		const updated = new TestPriceProvider()['applyUpdate'](product, {
			price: 12,
			currency: 'GBP',
		});

		expect(updated).toMatchObject({ price: 12, updatedBy: 'test' });
		expect(updated?.expiresAt).toBeUndefined();
	});

	it('sets the availability it is given', () => {
		const product = buildProduct({ region: 'GB' });

		const updated = new TestPriceProvider()['applyUpdate'](product, {
			price: 5,
			currency: 'GBP',
			availability: 'out-of-stock',
		});

		expect(updated).toMatchObject({
			price: 5,
			currency: 'GBP',
			availability: 'out-of-stock',
			updatedBy: 'test',
		});
	});

	it("drops an earlier provider's availability when given none", () => {
		const product = buildProduct({ region: 'GB', availability: 'in-stock' });

		const updated = new TestPriceProvider()['applyUpdate'](product, {
			price: 5,
			currency: 'GBP',
			availability: undefined,
		});

		expect(updated?.price).toBe(5);
		expect(updated?.availability).toBeUndefined();
	});

	it('leaves availability alone when the currency is rejected', () => {
		const product = buildProduct({ region: 'GB', availability: 'in-stock' });

		const updated = new TestPriceProvider()['applyUpdate'](product, {
			price: 5,
			currency: 'USD',
			availability: 'out-of-stock',
		});

		expect(updated).toBeUndefined();
		expect(product.availability).toBe('in-stock');
	});
});
