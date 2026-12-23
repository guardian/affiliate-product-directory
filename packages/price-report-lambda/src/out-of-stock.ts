import type { Product } from '@common/models';
import type { OutOfStockFile } from '@common/out-of-stock';
import { isOutOfStock, toOutOfStockProduct } from '@common/out-of-stock';

/**
 * Writes every product in the directory that's out of stock, for the tool's Out of stock
 * page, from a read of the whole pricing table. Runs after the daily price update, which
 * is when stock is refreshed.
 */
export async function publishOutOfStock(
	getAllProducts: () => Promise<Product[]>,
	write: (file: OutOfStockFile) => Promise<void>,
	now = Date.now,
): Promise<void> {
	const readAt = now();
	const products = (await getAllProducts())
		.filter(isOutOfStock)
		.map(toOutOfStockProduct);

	await write({ products, readAt });
	console.log(`Wrote ${products.length} out of stock products`);
}
