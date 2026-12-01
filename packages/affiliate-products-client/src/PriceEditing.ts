import type { Region } from '@common/models';
import { createContext } from 'react';

export interface PriceEditing {
	/** Fetches the list again, to show a price that has just been set. */
	onPriceEdit: () => void;
	/**
	 * The region of a draft's prices, in Composer's embed. A price set there for a product
	 * the directory doesn't have yet adds it to the directory.
	 */
	draftRegion?: Region;
	/**
	 * In Composer's embed, whose iframe is as tall as its contents rather than the screen:
	 * told where the open price modal ends, or undefined once it closes, so the iframe can
	 * grow to fit it.
	 */
	onModalBottom?: (bottom: number | undefined) => void;
}

export const PriceEditingContext = createContext<PriceEditing>({
	onPriceEdit: () => undefined,
});
