import { getConfig } from '@common/config';
import type {
	APIGatewayAuthorizerResult,
	APIGatewayRequestAuthorizerEvent,
} from 'aws-lambda';
import { createPandaAuthenticate } from './auth';

// Created once per Lambda instance, so warm invocations reuse the cached Panda key.
const authenticate = createPandaAuthenticate(getConfig().stage);

/**
 * API Gateway's authoriser for the tool's pages. It rejects a request without a valid Panda
 * cookie, so that API Gateway redirects it to the login page.
 */
export const handler = async (
	event: APIGatewayRequestAuthorizerEvent,
): Promise<APIGatewayAuthorizerResult> => {
	const user = await authenticate(
		event.headers?.Cookie ?? event.headers?.cookie,
	);
	if (!user) {
		// This exact message makes API Gateway send its UNAUTHORIZED gateway response.
		throw new Error('Unauthorized');
	}
	return {
		principalId: user.email,
		policyDocument: {
			Version: '2012-10-17',
			Statement: [
				{
					Action: 'execute-api:Invoke',
					Effect: 'Allow',
					Resource: event.methodArn,
				},
			],
		},
	};
};
