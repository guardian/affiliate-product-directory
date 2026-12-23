import type { DynamoService } from '@common/database-service';
import type { Product } from '@common/models';
import { AmazonPriceProvider } from '@price-update/price-providers/amazon/AmazonPriceProvider';
import type {
	PriceProvider,
	PriceRefreshResult,
	PriceRequest,
} from '@price-update/price-providers/PriceProvider';
import { ShopifyPriceProvider } from '@price-update/price-providers/shopify/ShopifyPriceProvider';
import { SkimlinksPriceProvider } from '@price-update/price-providers/skimlinks/SkimlinksPriceProvider';

type Partner = 'amazon' | 'other';
type CategorisedRequests = Record<Partner, PriceRequest[]>;
const IN_FLIGHT_WRITE_MARGIN_MS = 30_000;

export class ProductsUpdater {
	/** Providers for each category, in priority order. Products a provider can't price fall through to the next. */
	private providers: Record<Partner, PriceProvider[]> = {
		amazon: [new AmazonPriceProvider()],
		other: [new ShopifyPriceProvider(), new SkimlinksPriceProvider()],
	};

	constructor(private readonly dynamoService: DynamoService) {}

	/**
	 * This is the main entry point for updating the prices, it will get all products in the DB
	 *  and check affiliate partners for the latest prices, and lastly updated the DB.
	 *  Writing to the DB is what updates the prices CSV: see product-prices-csv-lambda.
	 */
	public async refreshPrices() {
		const updatedAtCutoff = Date.now() - IN_FLIGHT_WRITE_MARGIN_MS;
		// Leaves out manual prices that haven't expired, so the providers never see them.
		const categorised = this.categoriseProducts(await this.getProductsFromDB());

		const [amazon, other] = await Promise.all([
			this.refreshWithFallback(categorised.amazon, this.providers.amazon),
			this.refreshWithFallback(categorised.other, this.providers.other),
		]);

		// Any manual price left unpriced here has expired, as unexpired ones were left out above.
		const cleared = this.clearExpiredManualPrices(
			[...amazon.notUpdated, ...other.notUpdated].map(({ product }) => product),
		);
		const allProducts = [...amazon.updated, ...other.updated, ...cleared];
		const { skipped } = await this.dynamoService.updateProducts({
			items: allProducts,
			updatedAtCutoff,
		});
		if (skipped.length > 0) {
			console.log(
				`Left ${skipped.length} product(s) as they were, as they were changed or removed during this run: ${skipped.join(', ')}`,
			);
		}
	}

	public async getProductsFromDB(): Promise<Product[]> {
		// only update products that are active
		return (await this.dynamoService.getAllProducts()).filter(
			(v) => v.removed !== 'true',
		);
	}

	/**
	 *
	 * This function returns the latest price (if available) for a list of products
	 * that need to be previewed - i.e. displayed and saved before publication
	 */
	public async getPreviewPrices(
		requestProducts: Product[],
	): Promise<Product[]> {
		// Fetch from the DB in case there is a manual override for this product
		const maybeStoredProducts = await Promise.all(
			requestProducts.map(
				async (requestProduct) =>
					(await this.dynamoService.getProductPrice(
						requestProduct.productMerchantUrl,
					)) ?? requestProduct,
			),
		);

		const manualOverrides = maybeStoredProducts.filter((product) =>
			this.shouldSkipManualPrice(product),
		);

		const categorised = this.categoriseProducts(maybeStoredProducts);
		const [amazon, other] = await Promise.all([
			this.refreshWithFallback(categorised.amazon, this.providers.amazon),
			this.refreshWithFallback(categorised.other, this.providers.other),
		]);

		const allProducts = [...amazon.updated, ...other.updated];
		const { skipped } = await this.dynamoService.updateProducts({
			items: allProducts,
		});
		// A product disabled or enabled since it was read is left as it is in the table, so
		// that's what is returned for it.
		const skippedUrls = new Set(skipped);
		const current = await Promise.all(
			allProducts.map(async (product) =>
				skippedUrls.has(product.productMerchantUrl)
					? ((await this.dynamoService.getProductPrice(
							product.productMerchantUrl,
						)) ?? product)
					: product,
			),
		);

		return [...manualOverrides, ...current];
	}

	/** Tries each provider in turn, passing on only the products the previous ones couldn't price. */
	private async refreshWithFallback(
		requests: PriceRequest[],
		providers: PriceProvider[],
	): Promise<PriceRefreshResult> {
		const updated: Product[] = [];
		let remaining = requests;

		for (const provider of providers) {
			if (remaining.length === 0) {
				break;
			}

			const result = await provider.refreshPrices(remaining);
			updated.push(...result.updated);
			remaining = result.notUpdated;
		}

		return { updated, notUpdated: remaining };
	}

	/**
	 * Clears the price from expired manual overrides that no provider could price, so an
	 * out-of-date manual price isn't kept. Active overrides never reach the providers.
	 */
	private clearExpiredManualPrices(notUpdated: Product[]): Product[] {
		const cleared = notUpdated
			.filter((product) => product.updatedBy === 'manualOverride')
			.map((product) => ({
				...product,
				price: undefined,
				currency: undefined,
				// No provider priced it, so any stock it has is as out of date as the price.
				availability: undefined,
				expiresAt: undefined,
				updatedBy: undefined,
				updatedAt: Date.now(),
			}));
		if (cleared.length > 0) {
			console.log(
				`Cleared ${cleared.length} expired manual price(s) that no provider could price: ${cleared.map((p) => p.productMerchantUrl).join(', ')}`,
			);
		}
		return cleared;
	}

	private shouldSkipManualPrice(product: Product): boolean {
		return (
			product.updatedBy === 'manualOverride' &&
			(product.expiresAt === undefined || product.expiresAt > Date.now())
		);
	}

	private getPartner(retailerUrl: string): Partner {
		const amazonHosts = new Set([
			'amazon.com',
			'www.amazon.com',
			'amazon.co.uk',
			'www.amazon.co.uk',
		]);
		const hostname = new URL(retailerUrl).hostname.toLowerCase();
		return amazonHosts.has(hostname) ? 'amazon' : 'other';
	}

	/** Routes each product to a partner. Providers are given the stored URL as its retailer URL. */
	private categoriseProducts(products: Product[]): CategorisedRequests {
		const categorised: CategorisedRequests = {
			amazon: [],
			other: [],
		};

		products.forEach((product) => {
			const retailerUrl = product.productMerchantUrl;
			try {
				if (this.shouldSkipManualPrice(product)) {
					console.log(
						`Skipping ${product.productMerchantUrl} as it has manual override ${product.expiresAt ? `until ${product.expiresAt}` : ''}`,
					);
				} else {
					const partner = this.getPartner(retailerUrl);
					categorised[partner].push({ product, retailerUrl });
				}
			} catch {
				console.log(
					`Received invalid URL ${product.productMerchantUrl} - could not determine best affiliate partner`,
				);
				categorised['other'].push({ product, retailerUrl });
			}
		});

		return categorised;
	}
}
