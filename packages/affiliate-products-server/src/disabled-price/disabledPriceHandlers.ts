import type { DynamoService } from '@common/database-service';
import type { Product } from '@common/models';
import { getRetailerUrl } from '@common/retailer-url';
import { changedWhileSaving } from '../types';
import { DisableRequestSchema, EnableRequestSchema } from './requestSchemas';

type HandlerResult =
	{ ok: true } | { ok: false; status: 400 | 404 | 409; error: string };

/** The product without its manual price, if it has one, as removing the override leaves it. */
const withoutManualPrice = (product: Product): Product =>
	product.updatedBy === 'manualOverride'
		? {
				...product,
				price: undefined,
				currency: undefined,
				expiresAt: undefined,
				updatedBy: 'manualOverrideRemoved',
				updatedAt: Date.now(),
			}
		: product;

/**
 * Stops a product's price being used in articles: it's left out of the prices CSV, so
 * articles show the price written in them. The price providers keep pricing it. A manual
 * price is removed, as a disabled product doesn't have one.
 */
export async function handleDisableRequest(
	request: unknown,
	dynamoService: DynamoService,
): Promise<HandlerResult> {
	const parsedRequest = DisableRequestSchema.safeParse(request);

	if (!parsedRequest.success) {
		return { ok: false, status: 400, error: parsedRequest.error.message };
	}
	const { productMerchantUrl, region } = parsedRequest.data;
	// The directory keeps a Skimlinks link's product under the retailer's URL.
	const retailUrl = getRetailerUrl(productMerchantUrl) ?? productMerchantUrl;

	const storedProduct = await dynamoService.getProductPrice(retailUrl);
	const activeProduct =
		storedProduct?.removed === 'true' ? undefined : storedProduct;
	// A draft's product is added to the directory, disabled. When the article is published,
	// the directory keeps the product as it is, so it stays disabled.
	const productDatabaseEntry =
		activeProduct ?? (region && { productMerchantUrl: retailUrl, region });

	if (!productDatabaseEntry) {
		return { ok: false, status: 404, error: 'Product not found' };
	}

	console.log(`Disabling the price of product ${retailUrl}`);
	const written = await dynamoService.replaceProduct(
		{ ...withoutManualPrice(productDatabaseEntry), disabled: 'true' },
		storedProduct,
	);
	return written ? { ok: true } : changedWhileSaving;
}

/** Lets articles use a disabled product's price again, as the price providers last set it. */
export async function handleEnableRequest(
	request: unknown,
	dynamoService: DynamoService,
): Promise<HandlerResult> {
	const parsedRequest = EnableRequestSchema.safeParse(request);

	if (!parsedRequest.success) {
		return { ok: false, status: 400, error: parsedRequest.error.message };
	}
	const { productMerchantUrl } = parsedRequest.data;
	const retailUrl = getRetailerUrl(productMerchantUrl) ?? productMerchantUrl;

	const storedProduct = await dynamoService.getProductPrice(retailUrl);

	if (!storedProduct || storedProduct.removed === 'true') {
		return { ok: false, status: 404, error: 'Product not found' };
	}

	console.log(`Enabling the price of product ${retailUrl}`);
	const written = await dynamoService.replaceProduct(
		{ ...storedProduct, disabled: undefined },
		storedProduct,
	);
	return written ? { ok: true } : changedWhileSaving;
}
