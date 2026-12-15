/* Implementation from recipes-backend */
/* eslint @typescript-eslint/naming-convention: "off"  -- PollingAction uses a more CAPI-like convention*/
import { getCapiKey } from '@common/capiKey';
import { getCapiBaseUrl, getConfig } from '@common/config';
import type { Content } from '@guardian/content-api-models/v1/content';
import { deserializeItemResponse } from './deserialize';

export enum PollingAction {
	CONTENT_EXISTS,
	CONTENT_MISSING,
	CONTENT_GONE,
	CONCIERGE_UNHAPPY,
	INTERNAL_BUG,
	UNEXPECTED_RESPONSE,
	RATE_LIMITED,
}

export interface PollingResult {
	action: PollingAction;
	content?: Content;
}

const MAX_CAPI_REDIRECTS = 20;
const REDIRECT_STATUSES = [301, 302, 303, 307, 308];

async function addCapiKeyParam(capiUrl: string): Promise<URL> {
	const url = new URL(capiUrl);
	// The URL can come from an event payload, so only ever send the key to this stage's CAPI.
	const capiOrigin = new URL(getCapiBaseUrl(getConfig().stage)).origin;
	if (url.origin !== capiOrigin) {
		throw new Error(
			`Refusing to send CAPI key to ${url.origin}, expected ${capiOrigin}`,
		);
	}
	url.searchParams.set('api-key', await getCapiKey());
	return url;
}

// Follow CAPI redirects manually, keeping every request on the original origin.
async function fetchCapiFollowingSameOriginRedirects(
	initialUrl: URL,
): Promise<Response> {
	const capiOrigin = initialUrl.origin;
	let url = initialUrl;

	for (let redirectCount = 0; ; redirectCount++) {
		// Check every destination before fetch can follow it.
		const response = await fetch(url, { redirect: 'manual' });
		const location = response.headers.get('location');
		if (!REDIRECT_STATUSES.includes(response.status) || location === null) {
			return response;
		}

		const nextUrl = new URL(location, url);
		await response.body?.cancel();
		if (nextUrl.origin !== capiOrigin) {
			throw new Error(
				`Refusing CAPI redirect to ${nextUrl.origin}, expected ${capiOrigin}`,
			);
		}
		if (redirectCount >= MAX_CAPI_REDIRECTS) {
			throw new Error('Too many CAPI redirects');
		}
		url = nextUrl;
	}
}

/**
 Makes a request to CAPI.
 @param capiUrl - Full URL to hit, including request parameters minus API key
 @return a Promise containing a PollingResult object indicating if the requested object exists or not, and containing
 the deserialised content if it does.
 */
export async function callCAPI(capiUrl: string): Promise<PollingResult> {
	const url = await addCapiKeyParam(capiUrl);
	const response = await fetchCapiFollowingSameOriginRedirects(url);

	switch (response.status) {
		case 200: {
			//we got the content
			const contentBuffer = await response.arrayBuffer();

			const contentBody = deserializeItemResponse(Buffer.from(contentBuffer));

			if (contentBody.content) {
				return {
					action: PollingAction.CONTENT_EXISTS,
					content: contentBody.content,
				};
			} else {
				throw new Error('Found content, but result object was blank?!');
			}
		}
		case 404: //content does not exist.
			console.log(`Nothing found for ${capiUrl}`);
			return {
				action: PollingAction.CONTENT_MISSING,
			};
		case 410: //content has gone. Hmmm. Is that what we want??
			console.log(`Content for ${capiUrl} has GONE in CAPI`);
			return {
				action: PollingAction.CONTENT_GONE,
			};
		case 429: //we hit our rate limit
			console.log(`Hit our rate limit for CAPI, retrying in the future`);
			return {
				action: PollingAction.RATE_LIMITED,
			};
		case 500: //concierge not happy. Re-post the incoming message, we need to keep looking.
		case 502:
		case 503:
		case 504:
			console.log(
				`WARNING CAPI returned ${response.status} indicating a remote fault. We will keep trying`,
			);
			return {
				action: PollingAction.CONCIERGE_UNHAPPY,
			};
		case 400: //we screwed up the request. This is a bug. DLQ the message and show an error.
			console.error(
				`CAPI returned ${response.status} indicating we sent an invalid request. Please fix the bug!`,
			);
			return {
				action: PollingAction.INTERNAL_BUG,
			};
		default: //whut?!
			console.error(`CAPI returned an unexpected response ${response.status}`);
			return {
				action: PollingAction.UNEXPECTED_RESPONSE,
			};
	}
}
