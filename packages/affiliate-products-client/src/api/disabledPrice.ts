import type { Region } from '@common/models';
import { sendPriceChange } from './priceChange';

/**
 * Stops a product's price being used in articles, which then show the price written in
 * them. The price providers keep pricing it. Any manual price is removed.
 */
export const disablePrice = (
	productMerchantUrl: string,
	// Adds the product to the directory in this region if it doesn't have it yet.
	region?: Region,
) =>
	sendPriceChange('/api/disabledPrice', 'POST', { productMerchantUrl, region });

/** Lets articles use a disabled product's price again, as the price providers last set it. */
export const enablePrice = (productMerchantUrl: string) =>
	sendPriceChange('/api/disabledPrice', 'DELETE', { productMerchantUrl });
