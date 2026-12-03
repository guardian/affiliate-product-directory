import { getConfig } from '@common/config';
import type {
	APIGatewayAuthorizerResult,
	APIGatewayRequestAuthorizerEvent,
} from 'aws-lambda';
import { createPandaAuthenticate } from './auth';
import type { Authenticate } from './types';

/**
 * A policy for the whole stage, not just this request's method and path, as API Gateway
 * caches the result for the cookie and uses it for the page's other requests too.
 * methodArn is arn:aws:execute-api:region:account:apiId/stage/METHOD/path.
 */
const policy = (
	methodArn: string,
	effect: 'Allow' | 'Deny',
	principalId: string,
): APIGatewayAuthorizerResult => {
	const [api, stage] = methodArn.split('/');
	return {
		principalId,
		policyDocument: {
			Version: '2012-10-17',
			Statement: [
				{
					Action: 'execute-api:Invoke',
					Effect: effect,
					Resource: `${api}/${stage}/*`,
				},
			],
		},
	};
};

/**
 * API Gateway's authoriser for the tool. It rejects a request for a page without a valid
 * Panda cookie, so that API Gateway redirects it to the login page, and denies a request
 * to the API or the embed, so that API Gateway answers it with a 401: the client's fetches
 * can't follow a redirect, and Composer's frame can't show the login page.
 */
export const createAuthorizer =
	(authenticate: Authenticate) =>
	async (
		event: APIGatewayRequestAuthorizerEvent,
	): Promise<APIGatewayAuthorizerResult> => {
		const user = await authenticate(
			event.headers?.Cookie ?? event.headers?.cookie,
		);
		if (user) {
			return policy(event.methodArn, 'Allow', user.email);
		}
		if (event.path === '/embed' || event.path.startsWith('/api/')) {
			return policy(event.methodArn, 'Deny', 'unauthenticated');
		}
		// This exact message makes API Gateway send its UNAUTHORIZED gateway response.
		throw new Error('Unauthorized');
	};

// Created on the first request and kept for the Lambda instance's later ones, so warm
// invocations reuse the cached Panda key, and importing this module has no side effects.
let authorize: ReturnType<typeof createAuthorizer> | undefined;

export const handler = (event: APIGatewayRequestAuthorizerEvent) => {
	authorize ??= createAuthorizer(createPandaAuthenticate(getConfig().stage));
	return authorize(event);
};
