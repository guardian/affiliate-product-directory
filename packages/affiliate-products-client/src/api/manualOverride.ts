import type { Region } from '@common/models';
import type { Currency } from '../currency';
import { sendPriceChange } from './priceChange';

/**
 * Sets a product's price by hand. The price providers leave it as it is until the expiry
 * date, if there is one, or until the override is removed.
 */
export const setPriceOverride = (override: {
	productMerchantUrl: string;
	currency: Currency;
	price: number;
	// When the price stops being kept, as an ISO instant such as 2026-10-31T23:59:59.999Z.
	expiryDate?: string;
	// Adds the product to the directory in this region if it doesn't have it yet.
	region?: Region;
}) => sendPriceChange('/api/manualOverride', 'POST', override);

/** Removes a manual override, leaving the product unpriced until a price provider prices it. */
export const removePriceOverride = (productMerchantUrl: string) =>
	sendPriceChange('/api/manualOverride', 'DELETE', { productMerchantUrl });
