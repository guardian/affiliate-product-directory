import { jest } from '@jest/globals';
import type {
	PriceRefreshResult,
	PriceRequest,
} from '@price-update/price-providers/PriceProvider';

const mockAmazonRefreshPrices =
	jest.fn<(requests: PriceRequest[]) => Promise<PriceRefreshResult>>();

jest.unstable_mockModule(
	'@price-update/price-providers/amazon/AmazonPriceProvider',
	() => ({
		AmazonPriceProvider: jest.fn(() => ({
			refreshPrices: mockAmazonRefreshPrices,
		})),
	}),
);

export { mockAmazonRefreshPrices };
