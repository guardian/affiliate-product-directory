import { jest } from '@jest/globals';
import type { PricedProduct } from '@common/models';
import type { OutOfStockFile } from '@common/out-of-stock';

const mockWriteProductsToS3File =
	jest.fn<(products: PricedProduct[]) => Promise<void>>();
const mockWriteOutOfStockToS3File =
	jest.fn<(file: OutOfStockFile) => Promise<void>>();

jest.unstable_mockModule('@prices-csv/S3FileWriter', () => ({
	S3FileWriter: jest.fn(() => ({
		writeProductsToS3File: mockWriteProductsToS3File,
		writeOutOfStockToS3File: mockWriteOutOfStockToS3File,
	})),
}));

export { mockWriteOutOfStockToS3File, mockWriteProductsToS3File };
