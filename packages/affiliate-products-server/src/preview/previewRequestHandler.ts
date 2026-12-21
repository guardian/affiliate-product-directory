import type { Product } from '@common/models';
import { getRetailerUrl } from '@common/retailer-url';
import type { ProductsUpdater } from '@price-update/ProductsUpdater';
import { PreviewRequestSchema } from './requestSchema';

type HandlerResult =
	| { ok: true; products: Array<Product | Record<string, string>> }
	| { ok: false; status: 400; error: string };

export async function handlePreviewRequest(
	request: unknown,
	productsUpdater: ProductsUpdater,
): Promise<HandlerResult> {
	const parsedRequest = PreviewRequestSchema.safeParse(request);

	if (!parsedRequest.success) {
		return { ok: false, status: 400, error: parsedRequest.error.message };
	}

	const { products } = parsedRequest.data;

	// Map incoming URLs to retail URLs (extract if they're Skimlinks URLs)
	const urlMapping = new Map<string, string>(
		products.map((p) => [
			p.productMerchantUrl,
			getRetailerUrl(p.productMerchantUrl) ?? p.productMerchantUrl,
		]),
	);

	products.forEach((p) => {
		const retailUrl = urlMapping.get(p.productMerchantUrl)!;
		console.log(`Fetching preview price for ${retailUrl}`);
	});

	// Create products with retail URLs for price fetching
	const productsWithRetailUrls = products.map((p) => ({
		...p,
		productMerchantUrl: urlMapping.get(p.productMerchantUrl)!,
	}));

	const productsWithPrices = await productsUpdater.getPreviewPrices(
		productsWithRetailUrls,
	);

	const priceByProductKey = new Map(
		productsWithPrices.map((product) => [product.productMerchantUrl, product]),
	);

	return {
		ok: true,
		products: products.map((product) => {
			const retailUrl = urlMapping.get(product.productMerchantUrl)!;
			return (
				priceByProductKey.get(retailUrl) ?? {
					...product,
					message: 'No live price available',
				}
			);
		}),
	};
}
