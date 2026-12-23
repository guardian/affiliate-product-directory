/** The result of changing a product's price: undefined if it worked, or what went wrong. */
export type PriceChangeResult = { error: string } | undefined;

/** The server's own message for a failed request, if it sent one. */
const serverError = async (response: Response) => {
	try {
		const body = (await response.json()) as { error?: unknown };
		return typeof body.error === 'string' ? body.error : undefined;
	} catch {
		return undefined;
	}
};

/** Sends a change to a product's price, such as a manual price, to one of the tool's endpoints. */
export const sendPriceChange = async (
	path: string,
	method: 'POST' | 'DELETE',
	body: object,
): Promise<PriceChangeResult> => {
	const response = await fetch(path, {
		method,
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body),
	});
	if (response.ok) {
		return undefined;
	}
	if (response.status === 401) {
		return {
			error: 'Your login has expired. Reload the page to log in again.',
		};
	}
	if (response.status === 404) {
		return {
			error:
				'The directory doesn’t have this link as a product, so its price can’t be changed.',
		};
	}
	// Refused because of the product's state, such as setting a disabled product's price.
	if (response.status === 409) {
		return {
			error: (await serverError(response)) ?? 'The price can’t be changed.',
		};
	}
	return { error: `The price couldn’t be saved (${response.status}).` };
};
