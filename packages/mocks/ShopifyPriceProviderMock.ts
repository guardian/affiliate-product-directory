import { jest } from '@jest/globals';
import type {
	PriceRefreshResult,
	PriceRequest,
} from '@price-update/price-providers/PriceProvider';

const mockShopifyRefreshPrices =
	jest.fn<(requests: PriceRequest[]) => Promise<PriceRefreshResult>>();

jest.unstable_mockModule(
	'@price-update/price-providers/shopify/ShopifyPriceProvider',
	() => ({
		ShopifyPriceProvider: jest.fn(() => ({
			refreshPrices: mockShopifyRefreshPrices,
		})),
	}),
);

export { mockShopifyRefreshPrices };
