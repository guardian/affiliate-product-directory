import { registerMetric } from '@common/cloudwatch';
import {
	type Availability,
	isAvailability,
	type Product,
	type Region,
} from '@common/models';
import { getRetailerUrl } from '@common/retailer-url';
import type {
	SkimlinksMatch,
	SkimlinksProductsResponse,
} from '@price-update/models';
import {
	groupByRegion,
	REGIONS,
	SkimlinksProductsResponseSchema,
} from '@price-update/models';
import { PriceProvider } from '@price-update/price-providers/PriceProvider';
import {
	getSkimlinksAccessToken,
	getSkimlinksCredentials,
} from '@price-update/price-providers/skimlinks/skimlinksAuth';

export class SkimlinksPriceProvider extends PriceProvider {
	private readonly batchSize = 100;
	// Skimlinks allows 20 requests per minute.
	// Pessimistically allow more time
	private readonly minMsBetweenRequests = 60_000 / 15;

	constructor() {
		super('skimlinks');
	}

	protected async fetchPrices(products: Product[]): Promise<Product[]> {
		console.log(`Fetching Skimlinks prices for ${products.length} products`);
		const productData = await this.fetchProductData(products);
		return this.updateProducts(products, productData);
	}

	private async fetchProductData(
		products: Product[],
	): Promise<SkimlinksProductsResponse['results']> {
		const { publisherId, publisherDomainId } = await getSkimlinksCredentials();
		const accessToken = await getSkimlinksAccessToken();
		const byRegion = groupByRegion(products);
		const productData: SkimlinksProductsResponse['results'] = {};

		for (const region of REGIONS) {
			for (const batch of this.chunk(byRegion[region], this.batchSize)) {
				const results = await this.batchRequest({
					batch,
					region,
					publisherId,
					publisherDomainId: publisherDomainId[region],
					accessToken,
				});

				Object.assign(productData, results);

				await new Promise((resolve) =>
					setTimeout(resolve, this.minMsBetweenRequests),
				);
			}
		}

		return productData;
	}

	private async batchRequest({
		batch,
		region,
		publisherId,
		publisherDomainId,
		accessToken,
	}: {
		batch: Product[];
		region: Region;
		publisherId: string;
		publisherDomainId: string;
		accessToken: string;
	}): Promise<SkimlinksProductsResponse['results']> {
		const params = new URLSearchParams({
			access_token: accessToken,
			publisher_domain_id: publisherDomainId,
			exclude_domains: '',
			referrer_url: 'theguardian.com',
			per_merchant_limit: '1',
			country_code: SKIMLINKS_COUNTRY_CODE[region],
			product_id_type: 'asin',
			alternatives_size: '0',
		});

		const endpoint = new URL(
			`https://products.skimapis.com/v1/publisher/${publisherId}/products?${params}`,
		);

		// Extract retail URLs from products (in case they're Skimlinks URLs)
		const retailUrls = batch.map(
			(product) =>
				getRetailerUrl(product.productMerchantUrl) ??
				product.productMerchantUrl,
		);

		const results = await this.withRetry(async () => {
			const response = await fetch(endpoint, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					product_urls: retailUrls,
				}),
			});
			if (!response.ok) {
				throw new Error(
					`Skimlinks products request failed: ${response.status} ${response.statusText}`,
				);
			}

			await registerMetric('SkimlinksProductsFetched', batch.length);
			return SkimlinksProductsResponseSchema.parse(await response.json());
		});

		return results.results;
	}

	private updateProducts(
		products: Product[],
		productData: SkimlinksProductsResponse['results'],
	): Product[] {
		const updated: Product[] = [];

		for (const product of products) {
			const retailUrl =
				getRetailerUrl(product.productMerchantUrl) ??
				product.productMerchantUrl;
			const match = productData[retailUrl]?.[0];

			if (!match) {
				continue;
			}

			const refreshed = this.applyUpdate(product, {
				price: match.price,
				currency: match.currency,
				availability: skimlinksAvailability(match),
			});
			if (refreshed) {
				updated.push(refreshed);
			}
		}

		return updated;
	}
}

const SKIMLINKS_COUNTRY_CODE: Record<Region, string> = { GB: 'GB', US: 'US' };

/**
 * `latest_availability` is preferred, as it's the only one that can say a product is on
 * pre-order. Without it, `is_available` says whether it's in stock.
 */
const skimlinksAvailability = ({
	is_available,
	latest_availability,
}: SkimlinksMatch): Availability | undefined => {
	if (latest_availability && isAvailability(latest_availability)) {
		return latest_availability;
	}
	if (is_available === true) {
		return 'in-stock';
	}
	if (is_available === false) {
		return 'out-of-stock';
	}
	return undefined;
};
