import { jest } from '@jest/globals';
import { mockUser } from '@mocks/AuthMock';
import type { APIGatewayRequestAuthorizerEvent } from 'aws-lambda';
import { createAuthorizer } from './authorizer';
import type { Authenticate } from './types';

const methodArn = (path: string) =>
	`arn:aws:execute-api:eu-west-1:123456789012:abc123/prod/GET${path}`;

const event = (path: string, headers: Record<string, string> = {}) =>
	({
		type: 'REQUEST',
		methodArn: methodArn(path),
		httpMethod: 'GET',
		path,
		headers,
	}) as APIGatewayRequestAuthorizerEvent;

const requestPolicy = (
	path: string,
	effect: 'Allow' | 'Deny',
	principalId: string,
) => ({
	principalId,
	policyDocument: {
		Version: '2012-10-17',
		Statement: [
			{
				Action: 'execute-api:Invoke',
				Effect: effect,
				Resource: methodArn(path),
			},
		],
	},
});

describe('createAuthorizer', () => {
	let log: jest.Spied<typeof console.log>;
	beforeEach(() => {
		// Each decision is logged, which would otherwise fill the test output.
		log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
	});
	afterEach(() => {
		log.mockRestore();
	});

	it.each([
		[
			'a logged-in user',
			mockUser,
			'/api/articles',
			{
				outcome: 'allow',
				user: mockUser.email,
				method: 'GET',
				path: '/api/articles',
			},
		],
		[
			'a logged-out page request',
			undefined,
			'/',
			{ outcome: 'redirect', method: 'GET', path: '/' },
		],
	])(
		'logs who asked for what, and the outcome, for %s',
		async (_, user, path, line) => {
			await createAuthorizer(() => Promise.resolve(user))(event(path)).catch(
				() => undefined,
			);

			expect(log).toHaveBeenCalledWith(JSON.stringify(line));
		},
	);

	it("allows a logged-in user's request", async () => {
		const authorize = createAuthorizer(() => Promise.resolve(mockUser));

		const result = await authorize(
			event('/api/articles', { Cookie: 'gutoolsAuth-assym=abc' }),
		);

		expect(result).toEqual(
			requestPolicy('/api/articles', 'Allow', mockUser.email),
		);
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

			expect(result).toEqual(requestPolicy(path, 'Deny', 'unauthenticated'));
		},
	);

	it('denies an API request with no cookies at all, rather than redirecting it', async () => {
		const authorize = createAuthorizer(() => Promise.resolve(undefined));

		const result = await authorize(event('/api/articles'));

		expect(result).toEqual(
			requestPolicy('/api/articles', 'Deny', 'unauthenticated'),
		);
	});
});
