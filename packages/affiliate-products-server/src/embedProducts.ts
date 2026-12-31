import { EmbedProductsRequestSchema } from '@common/embed';
import type { EmbedProductsResponse } from '@common/embed';
import type { Product as StoredProduct } from '@common/models';
import { getRetailerUrl } from '@common/retailer-url';
import { createProductPrices } from './productPrices';

type Result =
	{ ok: true; body: EmbedProductsResponse } | { ok: false; error: string };

/**
 * The directory's prices for the URLs the embed has sent. URLs not yet in the directory
 * are previewed, and successfully priced products are saved.
 *
 * If a URL is a Skimlinks redirect, the retail URL is extracted and used for lookups.
 */
export const embedProducts = async (
	request: unknown,
	userEmail: string,
	getProductsByUrl: (urls: string[]) => Promise<StoredProduct[]>,
	getPreviewPrices: (products: StoredProduct[]) => Promise<StoredProduct[]>,
): Promise<Result> => {
	const message = EmbedProductsRequestSchema.safeParse(request);
	if (!message.success) {
		return { ok: false, error: message.error.message };
	}

	const { region, urls, composerId } = message.data;

	// Map incoming URLs to their retail URLs (extract if they're Skimlinks URLs)
	const urlMapping = new Map<string, string>(
		urls.map((url) => [url, getRetailerUrl(url) ?? url]),
	);

	const retailUrls = Array.from(urlMapping.values());
	const stored =
		retailUrls.length > 0 ? await getProductsByUrl(retailUrls) : [];
	const storedUrls = new Set(
		stored.map((product) => product.productMerchantUrl),
	);
	const missingRetailUrls = retailUrls.filter((url) => !storedUrls.has(url));
	const previewed =
		missingRetailUrls.length > 0
			? await getPreviewPrices(
					missingRetailUrls.map((productMerchantUrl) => ({
						productMerchantUrl,
						region,
					})),
				)
			: [];
	const inDirectory = new Set(
		[...stored, ...previewed]
			.filter((product) => product.removed !== 'true')
			.map((product) => product.productMerchantUrl),
	);
	const prices = await createProductPrices(() =>
		Promise.resolve([...stored, ...previewed]),
	)(retailUrls);
	console.log('Embed products summary:', {
		region,
		requested: urls.length,
		uniqueRetailUrls: new Set(retailUrls).size,
		storedRecords: stored.length,
		missingUrls: missingRetailUrls.length,
		previewRecords: previewed.length,
		pricedRetailUrls: prices.size,
		composerId,
		userEmail,
	});
	return {
		ok: true,
		body: {
			prices: Object.fromEntries(
				urls.map((url) => {
					const retailUrl = urlMapping.get(url)!;
					return [
						url,
						{
							...prices.get(retailUrl),
							...(!inDirectory.has(retailUrl) && { notInDirectory: true }),
						},
					];
				}),
			),
		},
	};
};
