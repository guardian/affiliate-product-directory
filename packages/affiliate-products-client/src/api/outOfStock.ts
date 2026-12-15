import type { OutOfStockProducts } from '@common/out-of-stock';

export type OutOfStockState =
	| { status: 'loading' }
	| { status: 'loaded'; outOfStock: OutOfStockProducts }
	| { status: 'error' };

/** Every product in the directory that's out of stock now, with the articles each is in. */
export const fetchOutOfStock = async (
	signal: AbortSignal,
): Promise<OutOfStockState> => {
	try {
		const response = await fetch('/api/out-of-stock', { signal });
		if (!response.ok) {
			return { status: 'error' };
		}
		const outOfStock = (await response.json()) as OutOfStockProducts;
		return { status: 'loaded', outOfStock };
	} catch (error) {
		if (error instanceof DOMException && error.name === 'AbortError') {
			return { status: 'loading' };
		}
		console.error('Error fetching out of stock products:', error);
		return { status: 'error' };
	}
};
