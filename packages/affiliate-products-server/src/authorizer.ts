import { getConfig } from '@common/config';
import type {
	APIGatewayAuthorizerResult,
	APIGatewayRequestAuthorizerEvent,
} from 'aws-lambda';
import { createPandaAuthenticate } from './auth';
import type { Authenticate } from './types';

/**
 * API Gateway's authoriser for the tool's pages. It rejects a request without a valid Panda
 * cookie, so that API Gateway redirects it to the login page.
 */
export const createAuthorizer =
	(authenticate: Authenticate) =>
	async (
		event: APIGatewayRequestAuthorizerEvent,
	): Promise<APIGatewayAuthorizerResult> => {
		const user = await authenticate(
			event.headers?.Cookie ?? event.headers?.cookie,
		);
		if (!user) {
			// This exact message makes API Gateway send its UNAUTHORIZED gateway response.
			throw new Error('Unauthorized');
		}
		// The whole stage is allowed, not just this request's method and path, as API Gateway
		// caches the result for the cookie and uses it for the page's other requests too.
		// methodArn is arn:aws:execute-api:region:account:apiId/stage/METHOD/path.
		const [api, stage] = event.methodArn.split('/');
		return {
			principalId: user.email,
			policyDocument: {
				Version: '2012-10-17',
				Statement: [
					{
						Action: 'execute-api:Invoke',
						Effect: 'Allow',
						Resource: `${api}/${stage}/*`,
					},
				],
			},
		};
	};

// Created on the first request and kept for the Lambda instance's later ones, so warm
// invocations reuse the cached Panda key, and importing this module has no side effects.
let authorize: ReturnType<typeof createAuthorizer> | undefined;

export const handler = (event: APIGatewayRequestAuthorizerEvent) => {
	authorize ??= createAuthorizer(createPandaAuthenticate(getConfig().stage));
	return authorize(event);
};
