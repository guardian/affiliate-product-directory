const isSkimlinksHost = (hostname: string): boolean =>
	hostname === 'skimresources.com' || hostname.endsWith('.skimresources.com');

const parseUrl = (url: string): URL | undefined => {
	try {
		return new URL(url);
	} catch {
		return undefined;
	}
};

// Returns the wrapper's destination, or undefined if it has no valid HTTP(S) destination.
const unwrapOnce = (wrapper: URL): string | undefined => {
	const destination = wrapper.searchParams.get('url');
	if (!destination) {
		return undefined;
	}
	const destinationUrl = parseUrl(destination);
	if (
		destinationUrl?.protocol !== 'https:' &&
		destinationUrl?.protocol !== 'http:'
	) {
		return undefined;
	}
	return destination;
};

// Handles one level of nesting. A link that is still a Skimlinks wrapper after
// two unwraps is treated as broken, so it's never returned as a retailer URL.
export function getRetailerUrl(url: string | undefined): string | undefined {
	if (url === undefined) {
		return undefined;
	}
	const parsed = parseUrl(url);
	if (!parsed || !isSkimlinksHost(parsed.hostname)) {
		return url;
	}
	const firstDestination = unwrapOnce(parsed);
	if (firstDestination === undefined) {
		return undefined;
	}
	const nested = parseUrl(firstDestination);
	if (!nested || !isSkimlinksHost(nested.hostname)) {
		return firstDestination;
	}
	const secondDestination = unwrapOnce(nested);
	if (
		secondDestination === undefined ||
		isSkimlinksHost(parseUrl(secondDestination)?.hostname ?? '')
	) {
		return undefined;
	}
	return secondDestination;
}
