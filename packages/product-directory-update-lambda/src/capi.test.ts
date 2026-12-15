import { jest } from '@jest/globals';
import type * as CapiModule from './capi';

const mockGetCapiKey = jest.fn(() => Promise.resolve('secret-key'));
jest.unstable_mockModule('@common/capiKey', () => ({
	getCapiKey: mockGetCapiKey,
}));

const mockFetch = jest.fn(() =>
	Promise.resolve(new Response(null, { status: 404 })),
);

describe('callCAPI', () => {
	let callCAPI: typeof CapiModule.callCAPI;
	let PollingAction: typeof CapiModule.PollingAction;

	beforeAll(async () => {
		process.env.STACK = 'frontend';
		process.env.STAGE = 'PROD';
		process.env.APP = 'product-directory-update-lambda';
		global.fetch = mockFetch;
		({ callCAPI, PollingAction } = await import('./capi'));
	});
	beforeEach(() => {
		jest.clearAllMocks();
		mockFetch.mockReset();
		mockFetch.mockResolvedValue(new Response(null, { status: 404 }));
		process.env.STAGE = 'PROD';
	});

	it('sends the key to the stage CAPI origin', async () => {
		const result = await callCAPI(
			'https://content.guardianapis.com/path/to/article?format=thrift',
		);

		expect(result.action).toEqual(PollingAction.CONTENT_MISSING);
		expect(mockFetch).toHaveBeenCalledWith(
			new URL(
				'https://content.guardianapis.com/path/to/article?format=thrift&api-key=secret-key',
			),
			{ redirect: 'manual' },
		);
	});

	it('uses the CODE CAPI origin for CODE', async () => {
		process.env.STAGE = 'CODE';
		await callCAPI('https://content.code.dev-guardianapis.com/article');
		expect(mockFetch).toHaveBeenCalledWith(
			new URL(
				'https://content.code.dev-guardianapis.com/article?api-key=secret-key',
			),
			{ redirect: 'manual' },
		);
		jest.clearAllMocks();
		await expect(
			callCAPI('https://content.guardianapis.com/article'),
		).rejects.toThrow('Refusing to send CAPI key');
		expect(mockGetCapiKey).not.toHaveBeenCalled();
		expect(mockFetch).not.toHaveBeenCalled();
	});

	it.each([
		'https://attacker.example.com/path/to/article',
		'http://content.guardianapis.com/path/to/article',
		'https://content.guardianapis.com.attacker.example.com/path',
		'https://content.code.dev-guardianapis.com/path/to/article',
	])(
		'rejects %s without reading the key or making a request',
		async (capiUrl) => {
			await expect(callCAPI(capiUrl)).rejects.toThrow(
				'Refusing to send CAPI key',
			);
			expect(mockGetCapiKey).not.toHaveBeenCalled();
			expect(mockFetch).not.toHaveBeenCalled();
		},
	);

	it('follows same-origin redirects without automatically adding the key', async () => {
		mockFetch.mockResolvedValueOnce(
			new Response(null, {
				status: 302,
				headers: { location: '/new-article' },
			}),
		);

		await callCAPI('https://content.guardianapis.com/article');

		expect(mockFetch).toHaveBeenNthCalledWith(
			2,
			new URL('https://content.guardianapis.com/new-article'),
			{ redirect: 'manual' },
		);
	});

	it('rejects a cross-origin redirect before requesting it', async () => {
		mockFetch
			.mockResolvedValueOnce(
				new Response(null, {
					status: 302,
					headers: { location: '/redirect' },
				}),
			)
			.mockResolvedValueOnce(
				new Response(null, {
					status: 307,
					headers: { location: 'https://attacker.example.com/steal' },
				}),
			);

		await expect(
			callCAPI('https://content.guardianapis.com/article'),
		).rejects.toThrow('Refusing CAPI redirect');
		expect(mockFetch).toHaveBeenCalledTimes(2);
	});

	it('rejects excessive redirects', async () => {
		mockFetch.mockResolvedValue(
			new Response(null, {
				status: 301,
				headers: { location: '/redirect' },
			}),
		);
		await expect(
			callCAPI('https://content.guardianapis.com/article'),
		).rejects.toThrow('Too many CAPI redirects');
		expect(mockFetch).toHaveBeenCalledTimes(21);
	});
});
