import { jest } from '@jest/globals';
import { mockUser } from '@mocks/AuthMock';
import type { APIGatewayRequestAuthorizerEvent } from 'aws-lambda';
import { createAuthorizer } from './authorizer';
import type { Authenticate } from './types';

const event = (path: string, headers: Record<string, string> = {}) =>
	({
		type: 'REQUEST',
		methodArn: `arn:aws:execute-api:eu-west-1:123456789012:abc123/prod/GET${path}`,
		path,
		headers,
	}) as APIGatewayRequestAuthorizerEvent;

const wholeStagePolicy = (effect: 'Allow' | 'Deny', principalId: string) => ({
	principalId,
	policyDocument: {
		Version: '2012-10-17',
		Statement: [
			{
				Action: 'execute-api:Invoke',
				Effect: effect,
				Resource: 'arn:aws:execute-api:eu-west-1:123456789012:abc123/prod/*',
			},
		],
	},
});

describe('createAuthorizer', () => {
	it("allows a logged-in user to the whole stage, so the result covers the page's other requests", async () => {
		const authorize = createAuthorizer(() => Promise.resolve(mockUser));

		const result = await authorize(
			event('/some/page', { Cookie: 'gutoolsAuth-assym=abc' }),
		);

		expect(result).toEqual(wholeStagePolicy('Allow', mockUser.email));
	});

	it.each(['Cookie', 'cookie'])(
		'checks the cookies from the %s header',
		async (header) => {
			const authenticate = jest.fn<Authenticate>(() =>
				Promise.resolve(mockUser),
			);

			await createAuthorizer(authenticate)(
				event('/', { [header]: 'gutoolsAuth-assym=abc' }),
			);

			expect(authenticate).toHaveBeenCalledWith('gutoolsAuth-assym=abc');
		},
	);

	it('rejects a page request without a valid Panda cookie, so API Gateway redirects it to login', async () => {
		const authorize = createAuthorizer(() => Promise.resolve(undefined));

		await expect(
			authorize(event('/', { Cookie: 'gutoolsAuth-assym=expired' })),
		).rejects.toThrow(new Error('Unauthorized'));
	});

	it.each(['/api/articles', '/embed'])(
		'denies a request to %s without a valid Panda cookie, so API Gateway answers it with a 401',
		async (path) => {
			const authorize = createAuthorizer(() => Promise.resolve(undefined));

			const result = await authorize(
				event(path, { Cookie: 'gutoolsAuth-assym=expired' }),
			);

			expect(result).toEqual(wholeStagePolicy('Deny', 'unauthenticated'));
		},
	);
});
