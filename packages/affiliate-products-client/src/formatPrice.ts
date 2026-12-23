import { currencySymbol } from './currency';

// This mirrors formatPrice in dotcom-rendering's livePriceUtils (src/components/AffiliateProducts),
// so the tool shows a price the same way the site does. Keep the two in step.

const priceFormatter = new Intl.NumberFormat('en-GB', {
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
});

export const formatPrice = (price: number): string =>
	priceFormatter.format(price).replace(/\.00$/, '');

/** A price with its currency's symbol, such as £27 or $39.50. */
export const formatPriceWithCurrency = (currency: string, price: number) =>
	`${currencySymbol(currency)}${formatPrice(price)}`;
