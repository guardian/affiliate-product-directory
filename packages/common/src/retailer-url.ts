const isSkimlinksHost = (hostname: string): boolean =>
	hostname === 'skimresources.com' || hostname.endsWith('.skimresources.com');

const parseUrl = (url: string): URL | undefined => {
	try {
		return new URL(url);
	} catch {
		return undefined;
	}
};

// Returns the retailer URL from a Skimlinks link, or undefined if it has no valid HTTP(S) destination.
export function getRetailerUrl(url: string | undefined): string | undefined {
	if (url === undefined) {
		return undefined;
	}
	const parsed = parseUrl(url);
	if (!parsed || !isSkimlinksHost(parsed.hostname)) {
		return url;
	}
	const destination = parsed.searchParams.get('url');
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
}
