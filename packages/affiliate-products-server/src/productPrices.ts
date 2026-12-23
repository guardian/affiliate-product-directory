import type { Product } from '@common/models';
import { getRetailerUrl } from '@common/retailer-url';
import type { Article, ArticlesPage } from '@common/tool-models';
import type { GetProductPrices, ProductPrices } from './types';

/**
 * Looks up the directory's prices in the pricing table on every call, so the tool always
 * shows the table as it is. Products that have been removed from the directory are left
 * out, as are those that haven't been priced yet, unless they've been disabled, so that
 * the tool shows them as disabled.
 */
export const createProductPrices =
	(
		getProductsByUrl: (urls: string[]) => Promise<Product[]>,
	): GetProductPrices =>
	async (urls) => {
		const normalizedUrls = [
			...new Set(urls.map((url) => getRetailerUrl(url) ?? url)),
		];
		const products = await getProductsByUrl(normalizedUrls);
		return new Map(
			products
				.filter(
					(product) =>
						product.removed !== 'true' &&
						((product.price !== undefined && product.currency !== undefined) ||
							product.disabled === 'true'),
				)
				.map(
					({
						productMerchantUrl,
						currency,
						price,
						updatedAt,
						updatedBy,
						expiresAt,
						availability,
						disabled,
					}) => [
						productMerchantUrl,
						{
							currency,
							price,
							updatedAt,
							updatedBy,
							expiresAt,
							availability,
							...(disabled === 'true' && { disabled: true }),
						},
					],
				),
		);
	};

/** The URL of every product link on the page, its drafts' included, each once. */
export const productUrls = (page: ArticlesPage): string[] => [
	...new Set(
		[...(page.drafts ?? []), ...page.articles].flatMap((article) =>
			article.products.flatMap((product) =>
				product.links.map((link) => link.url),
			),
		),
	),
];

/** Adds the directory's price to each of the articles' product links that it has one for. */
export const attachProductPrices = (
	page: ArticlesPage,
	prices: ProductPrices,
): ArticlesPage => {
	const withPrices = (article: Article): Article => ({
		...article,
		products: article.products.map((product) => ({
			...product,
			links: product.links.map((link) => {
				const normalizedUrl = getRetailerUrl(link.url) ?? link.url;
				const price = prices.get(normalizedUrl);
				return {
					...link,
					...(price && price),
				};
			}),
		})),
	});
	return {
		...page,
		...(page.drafts && { drafts: page.drafts.map(withPrices) }),
		articles: page.articles.map(withPrices),
	};
};
