import { registerMetric } from '@common/cloudwatch';
import type { Availability, Product, Region } from '@common/models';
import { REGIONS } from '@price-update/models';
import {
	getAmazonAccessToken,
	getAmazonCredentials,
} from '@price-update/price-providers/amazon/amazonAuth';
import {
	AmazonGetItemsResponseSchema,
	type AmazonItem,
} from '@price-update/price-providers/amazon/amazonModels';
import {
	PriceProvider,
	type PriceRequest,
} from '@price-update/price-providers/PriceProvider';

const AMAZON_CREATORS_API_BASE_URL = 'https://creatorsapi.amazon/catalog/v1';
const MARKETPLACE: Record<Region, string> = {
	GB: 'www.amazon.co.uk',
	US: 'www.amazon.com',
};

interface ProductWithAsin {
	product: Product;
	asin: string;
}

export class AmazonPriceProvider extends PriceProvider {
	private readonly batchSize = 10;
	private readonly minMsBetweenRequests = 1000;

	private static readonly ASIN_REGEX = /\/(?:dp|gp\/product)\/([A-Z0-9]{10})/;

	constructor() {
		super('amazon');
	}

	protected async fetchPrices(requests: PriceRequest[]): Promise<Product[]> {
		console.log(`Fetching Amazon prices for ${requests.length} products`);
		const withAsin = this.extractAsins(requests);
		const itemsByKey = await this.fetchItemData(withAsin);
		return this.updateProducts(withAsin, itemsByKey);
	}

	// The same ASIN can exist in multiple marketplaces with different prices and
	// currencies, so items must be keyed by region as well as ASIN.
	private static itemKey(region: Region, asin: string): string {
		return `${region}:${asin}`;
	}

	private extractAsins(requests: PriceRequest[]): ProductWithAsin[] {
		const withAsin: ProductWithAsin[] = [];

		for (const { product, retailerUrl } of requests) {
			const match = AmazonPriceProvider.ASIN_REGEX.exec(retailerUrl);

			if (!match) {
				console.log('AmazonAsinExtractionFailed', product.productMerchantUrl);
				continue;
			}

			withAsin.push({ product, asin: match[1]! });
		}

		return withAsin;
	}

	private async fetchItemData(
		withAsin: ProductWithAsin[],
	): Promise<Record<string, AmazonItem>> {
		const credentials = await getAmazonCredentials();
		const itemsByKey: Record<string, AmazonItem> = {};

		for (const region of REGIONS) {
			const regionEntries = withAsin.filter(
				({ product }) => product.region === region,
			);
			if (regionEntries.length === 0) {
				continue;
			}

			const accessToken = await getAmazonAccessToken(region);

			for (const batch of this.chunk(regionEntries, this.batchSize)) {
				try {
					const items = await this.batchRequest({
						region,
						accessToken,
						partnerTag: credentials.partnerTag[region],
						asins: batch.map(({ asin }) => asin),
					});

					for (const item of items) {
						itemsByKey[AmazonPriceProvider.itemKey(region, item.asin)] = item;
					}
				} catch (error) {
					// A single batch failing shouldn't sink every other product's update.
					console.log('AmazonBatchFailed', region, error);
				}

				await this.sleep(this.minMsBetweenRequests);
			}
		}

		return itemsByKey;
	}

	private async batchRequest({
		region,
		accessToken,
		partnerTag,
		asins,
	}: {
		region: Region;
		accessToken: string;
		partnerTag: string;
		asins: string[];
	}): Promise<AmazonItem[]> {
		const marketplace = MARKETPLACE[region];

		return this.withRetry(async () => {
			const response = await fetch(`${AMAZON_CREATORS_API_BASE_URL}/getItems`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${accessToken}`,
					'x-marketplace': marketplace,
				},
				body: JSON.stringify({
					itemIds: asins,
					itemIdType: 'ASIN',
					marketplace,
					partnerTag,
					resources: [
						'itemInfo.title',
						'itemInfo.externalIds',
						'itemInfo.byLineInfo',
						'itemInfo.manufactureInfo',
						'offersV2.listings.price',
						'offersV2.listings.availability',
						'offersV2.listings.dealDetails',
						'offersV2.listings.merchantInfo',
						'offersV2.listings.condition',
						'images.primary.large',
					],
				}),
			});

			if (!response.ok) {
				throw new Error(
					`Amazon GetItems request failed: ${response.status} ${response.statusText}`,
				);
			}

			await registerMetric('AmazonProductsFetched', asins.length);

			const parsed = AmazonGetItemsResponseSchema.parse(await response.json());
			console.log(
				'Amazon GetItems response:',
				JSON.stringify({ region, parsed }),
			);
			return parsed.itemsResult?.items ?? [];
		});
	}

	private updateProducts(
		withAsin: ProductWithAsin[],
		itemsByKey: Record<string, AmazonItem>,
	): Product[] {
		const updated: Product[] = [];

		for (const { product, asin } of withAsin) {
			const item =
				itemsByKey[AmazonPriceProvider.itemKey(product.region, asin)];
			const listing = item?.offersV2?.listings?.find(
				(candidate) => candidate.isBuyBoxWinner === true,
			);
			const money = listing?.price?.money;

			if (!money) {
				continue;
			}

			const refreshed = this.applyUpdate(product, {
				price: money.amount,
				currency: money.currency,
				availability: AmazonPriceProvider.availability(
					product,
					listing.availability?.type,
				),
			});
			if (refreshed) {
				updated.push(refreshed);
			}
		}

		return updated;
	}

	// The OffersV2 availability types, from
	// https://affiliate-program.amazon.com/creatorsapi/docs/en-us/api-reference/resources/offersV2#availability
	// An item that can only be bought later counts as out of stock, and one that can be
	// ordered now but ships after a lead time counts as in stock.
	private static readonly AVAILABILITY_TYPES: Record<
		string,
		Availability | undefined
	> = {
		IN_STOCK: 'in-stock',
		IN_STOCK_SCARCE: 'in-stock',
		LEADTIME: 'in-stock',
		OUT_OF_STOCK: 'out-of-stock',
		UNAVAILABLE: 'out-of-stock',
		AVAILABLE_DATE: 'out-of-stock',
		PREORDER: 'pre-order',
		UNKNOWN: undefined,
	};

	private static availability(
		product: Product,
		type: string | undefined,
	): Availability | undefined {
		if (type === undefined) {
			return undefined;
		}
		const availability = AmazonPriceProvider.AVAILABILITY_TYPES[type];
		if (!(type in AmazonPriceProvider.AVAILABILITY_TYPES)) {
			console.log(
				'AmazonUnknownAvailability',
				type,
				product.productMerchantUrl,
			);
		}
		return availability;
	}

	private sleep(ms: number): Promise<void> {
		return new Promise((resolve) => setTimeout(resolve, ms));
	}
}
