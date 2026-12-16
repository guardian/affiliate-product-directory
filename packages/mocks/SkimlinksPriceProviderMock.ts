import { jest } from '@jest/globals';
import type {
	PriceRefreshResult,
	PriceRequest,
} from '@price-update/price-providers/PriceProvider';

const mockSkimlinksRefreshPrices =
	jest.fn<(requests: PriceRequest[]) => Promise<PriceRefreshResult>>();

jest.unstable_mockModule(
	'@price-update/price-providers/skimlinks/SkimlinksPriceProvider',
	() => ({
		SkimlinksPriceProvider: jest.fn(() => ({
			refreshPrices: mockSkimlinksRefreshPrices,
		})),
	}),
);

export { mockSkimlinksRefreshPrices };
