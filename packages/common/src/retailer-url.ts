export function getRetailerUrl(url: string | undefined): string | undefined {
	if (url === undefined) {
		return undefined;
	}
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return url;
	}
	while (
		parsed.hostname === 'skimresources.com' ||
		parsed.hostname.endsWith('.skimresources.com')
	) {
		const destination = parsed.searchParams.get('url');
		if (!destination) {
			return undefined;
		}
		try {
			parsed = new URL(destination);
		} catch {
			return undefined;
		}
		if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
			return undefined;
		}
		url = destination;
	}
	return url;
}
