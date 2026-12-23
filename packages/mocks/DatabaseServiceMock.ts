import { jest } from '@jest/globals';
import type { Product } from '@common/models';

const mockGetAllProducts =
	jest.fn<
		(args: { lastEvaluatedKey?: Record<string, unknown> }) => Promise<unknown[]>
	>();
const mockGetProductPrice =
	jest.fn<(args: { productMerchantUrl: string }) => Promise<unknown>>();
const mockUpdateProducts = jest.fn<
	(args: {
		items: Product[];
		updatedAtCutoff?: number;
	}) => Promise<{ skipped: string[] }>
>(() => Promise.resolve({ skipped: [] }));
const mockReplaceProduct =
	jest.fn<(item: Product, read: Product | undefined) => Promise<boolean>>();
const mockSaveProduct = jest.fn<(product: unknown) => Promise<void>>();
const mockGetProductsInArticle =
	jest.fn<(articleUrl: string) => Promise<string[]>>();
const mockGetArticlesForProduct =
	jest.fn<(productMerchantUrl: string) => Promise<string[]>>();
const mockMarkPricingProductAsRemoved =
	jest.fn<(productMerchantUrl: string) => Promise<void>>();
const mockMarkProductAsRemovedInArticle =
	jest.fn<(productMerchantUrl: string, articleUrl: string) => Promise<void>>();

jest.unstable_mockModule('@common/database-service', () => ({
	DynamoService: jest.fn(() => ({
		getAllProducts: mockGetAllProducts,
		updateProducts: mockUpdateProducts,
		replaceProduct: mockReplaceProduct,
		getProductPrice: mockGetProductPrice,
		saveProduct: mockSaveProduct,
		getProductsInArticle: mockGetProductsInArticle,
		getArticlesForProduct: mockGetArticlesForProduct,
		markPricingProductAsRemoved: mockMarkPricingProductAsRemoved,
		markProductAsRemovedInArticle: mockMarkProductAsRemovedInArticle,
	})),
}));

export {
	mockGetProductPrice,
	mockGetAllProducts,
	mockUpdateProducts,
	mockReplaceProduct,
	mockSaveProduct,
	mockGetProductsInArticle,
	mockGetArticlesForProduct,
	mockMarkPricingProductAsRemoved,
	mockMarkProductAsRemovedInArticle,
};
