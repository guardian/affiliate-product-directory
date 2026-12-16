import { getConfig } from '@common/config';
import { appName } from '@common/constants';
import { REGION_CURRENCY } from '@common/currency';
import type { Product } from '@common/models';
import { getParametersFromParameterStore } from '@common/parameterStore';

/**
 * Base class for an affiliate partner we fetch prices from (Skimlinks, Amazon, ...)
 */
export abstract class PriceProvider {
	/**
	 * Whether this provider is switched on, read from `/<stage>/<stack>/<app>/<name>/enabled`.
	 * Deliberately not cached across instances, so a new instance always picks up the current value.
	 */
	private readonly enabled: Promise<boolean>;

	/** @param name used as `updatedBy` on refreshed products and in the parameter store path, e.g. `'skimlinks'`. */
	constructor(protected readonly name: string) {
		this.enabled = this.fetchEnabled();
	}

	/**
	 * Refresh prices on these products, splitting them into those that were updated and those that weren't.
	 * If the provider is disabled, every product is returned as not updated.
	 */
	public async refreshPrices(
		requests: PriceRequest[],
	): Promise<PriceRefreshResult> {
		if (!(await this.enabled)) {
			console.log(
				`${this.name} price provider is disabled, skipping ${requests.length} products`,
			);
			return { updated: [], notUpdated: requests };
		}

		const updated = await this.fetchPrices(requests);
		const updatedIds = new Set(updated.map((p) => p.productMerchantUrl));
		return {
			updated,
			notUpdated: requests.filter(
				({ product }) => !updatedIds.has(product.productMerchantUrl),
			),
		};
	}

	/** Provider-specific price refresh, only called when the provider is enabled. */
	protected abstract fetchPrices(requests: PriceRequest[]): Promise<Product[]>;

	protected async withRetry<T>(operation: () => Promise<T>): Promise<T> {
		try {
			return await operation();
		} catch {
			await new Promise((resolve) => setTimeout(resolve, 3000));
			return operation();
		}
	}

	/**
	 * Applies field changes to a product and records who refreshed it and when.
	 * A price in any currency but the product's region's is not applied: the product is left
	 * as it was and undefined is returned, so that it counts as not updated.
	 */
	protected applyUpdate(
		product: Product,
		changes: ProductUpdate,
	): Product | undefined {
		const expectedCurrency = REGION_CURRENCY[product.region];
		if (
			changes.currency !== undefined &&
			changes.currency !== expectedCurrency
		) {
			console.log(
				`${this.name} priced ${product.region} product ${product.productMerchantUrl} in ${changes.currency}, not ${expectedCurrency}`,
			);
			return undefined;
		}

		Object.assign(product, changes);
		// A provider price replaces an expired manual one, so its expiry no longer applies.
		product.expiresAt = undefined;
		// Stock is only ever what this provider reported, so an earlier provider's is dropped.
		product.availability = changes.availability;
		product.updatedAt = Date.now();
		product.updatedBy = this.name;
		return product;
	}

	/** Splits an array into consecutive chunks of at most `size`. */
	protected chunk<T>(items: T[], size: number): T[][] {
		const batches: T[][] = [];
		for (let i = 0; i < items.length; i += size) {
			batches.push(items.slice(i, i + size));
		}
		return batches;
	}

	/** Anything other than `'true'`, including a missing parameter, counts as disabled. */
	private async fetchEnabled(): Promise<boolean> {
		const { stage, stack } = getConfig();
		const enabledKey = `/${stage}/${stack}/${appName}/${this.name}/enabled`;

		try {
			const parameters = await getParametersFromParameterStore([enabledKey]);
			return parameters[enabledKey] === 'true';
		} catch (error) {
			console.log(`Failed to read ${enabledKey}`, error);
			return false;
		}
	}
}

/**
 * A product to price, and the retailer URL to price it from. The product keeps its stored URL,
 * which is the key its price is saved against.
 */
export interface PriceRequest {
	product: Product;
	retailerUrl: string;
}

/** `updated` were priced by this provider; `notUpdated` should be offered to the next one. */
export interface PriceRefreshResult {
	updated: Product[];
	notUpdated: PriceRequest[];
}

/** Fields a provider is allowed to refresh (identity fields are immutable, timestamp/author are auto-stamped). */
type ProductUpdate = Partial<
	Pick<Product, 'removed' | 'removedAt' | 'price' | 'currency' | 'availability'>
>;
