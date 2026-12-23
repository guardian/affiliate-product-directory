import { getRetailerUrl } from '@common/retailer-url';
import type { DynamoService } from '../../../common/src/database-service';
import { changedWhileSaving } from '../types';
import {
	ManualOverrideDeleteRequestSchema,
	ManualOverrideRequestSchema,
} from './requestSchemas';

type HandlerResult =
	{ ok: true } | { ok: false; status: 400 | 404 | 409; error: string };

export async function handleOverrideRequest(
	request: unknown,
	dynamoService: DynamoService,
): Promise<HandlerResult> {
	const parsedRequest = ManualOverrideRequestSchema.safeParse(request);

	if (!parsedRequest.success) {
		return { ok: false, status: 400, error: parsedRequest.error.message };
	}
	const { currency, price, expiryDate, productMerchantUrl, region } =
		parsedRequest.data;

	// Extract retail URL if this is a Skimlinks URL
	const retailUrl = getRetailerUrl(productMerchantUrl) ?? productMerchantUrl;

	// A price kept until a moment already past would be replaced by the next price update.
	if (expiryDate && expiryDate.getTime() <= Date.now()) {
		return { ok: false, status: 400, error: 'The expiry date has passed' };
	}

	const storedProduct = await dynamoService.getProductPrice(retailUrl);
	const activeProduct =
		storedProduct?.removed === 'true' ? undefined : storedProduct;
	// A disabled product's price isn't used in articles, so it isn't set by hand either.
	if (activeProduct?.disabled === 'true') {
		return {
			ok: false,
			status: 409,
			error: "Enable this product's price before setting it by hand",
		};
	}
	// A draft's product is added to the directory with its price. When the article is
	// published, the directory keeps the product as it is, so the price stays.
	const productDatabaseEntry =
		activeProduct ?? (region && { productMerchantUrl: retailUrl, region });

	if (!productDatabaseEntry) {
		return { ok: false, status: 404, error: 'Product not found' };
	}

	console.log(
		`Setting manual override for product ${retailUrl} with ${currency}${price} ${expiryDate ? `with expiry date ${expiryDate.toDateString()}` : ''}`,
	);
	// Not written if the product changed since it was read, such as being disabled.
	const written = await dynamoService.replaceProduct(
		{
			...productDatabaseEntry,
			price,
			currency,
			expiresAt: expiryDate?.getTime(),
			updatedBy: 'manualOverride',
			updatedAt: Date.now(),
		},
		storedProduct,
	);
	return written ? { ok: true } : changedWhileSaving;
}

export async function handleOverrideDeleteRequest(
	request: unknown,
	dynamoService: DynamoService,
): Promise<HandlerResult> {
	const parsedRequest = ManualOverrideDeleteRequestSchema.safeParse(request);

	if (!parsedRequest.success) {
		return { ok: false, status: 400, error: parsedRequest.error.message };
	}

	const { productMerchantUrl } = parsedRequest.data;

	// Extract retail URL if this is a Skimlinks URL
	const retailUrl = getRetailerUrl(productMerchantUrl) ?? productMerchantUrl;

	const productDatabaseEntry = await dynamoService.getProductPrice(retailUrl);

	if (productDatabaseEntry === undefined) {
		return { ok: false, status: 404, error: 'Product not found' };
	}

	if (productDatabaseEntry.updatedBy !== 'manualOverride') {
		const errorMessage = `Tried to remove manualOverride of product ${retailUrl} but it was last updated by something else`;
		console.error(errorMessage);
		return {
			ok: false,
			status: 404,
			error: errorMessage,
		};
	}

	console.log(`Removing manual override for product ${retailUrl}`);
	const written = await dynamoService.replaceProduct(
		{
			...productDatabaseEntry,
			expiresAt: undefined,
			price: undefined,
			currency: undefined,
			updatedBy: 'manualOverrideRemoved',
			updatedAt: Date.now(),
		},
		productDatabaseEntry,
	);
	return written ? { ok: true } : changedWhileSaving;
}
