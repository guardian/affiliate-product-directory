import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import type * as DatabaseServiceModule from '@common/database-service';
import { EmbedProductsResponseSchema } from '@common/embed';
import type { Region } from '@common/models';
import type { Product } from '@common/models';
import { ArticlesPageSchema, AuthResponseSchema } from '@common/tool-models';
import { jest } from '@jest/globals';
import { mockAmazonRefreshPrices } from '@mocks/AmazonPriceProviderMock';
import { buildAuth, mockUser } from '@mocks/AuthMock';
import { mockGetCapiKey } from '@mocks/CapiKeyMock';
import {
	mockGetProductPrice,
	mockReplaceProduct,
	mockUpdateProducts,
} from '@mocks/DatabaseServiceMock';
import { request } from '@mocks/ExpressRequestMock';
import { mockShopifyRefreshPrices } from '@mocks/ShopifyPriceProviderMock';
import { mockSkimlinksRefreshPrices } from '@mocks/SkimlinksPriceProviderMock';
import type * as AppModule from './app';
import type { Auth, ListDrafts } from './types';

let DynamoService: typeof DatabaseServiceModule.DynamoService;
let createApp: typeof AppModule.createApp;

mockGetCapiKey.mockImplementation(() => Promise.resolve('code-key'));

describe('createApp', () => {
	let clientDir: string;
	beforeEach(() => {
		jest.clearAllMocks();
		[
			mockAmazonRefreshPrices,
			mockShopifyRefreshPrices,
			mockSkimlinksRefreshPrices,
		].forEach((mock) =>
			mock.mockImplementation((requests) =>
				Promise.resolve({ updated: [], notUpdated: requests }),
			),
		);
	});

	beforeAll(async () => {
		clientDir = mkdtempSync(path.join(tmpdir(), 'affiliate-products-client-'));
		mkdirSync(path.join(clientDir, 'assets'));
		writeFileSync(path.join(clientDir, 'index.html'), '<div id="root"></div>');
		writeFileSync(
			path.join(clientDir, 'assets', 'index-abc123.js'),
			'console.log("app");',
		);
		({ DynamoService } = await import('@common/database-service'));
		({ createApp } = await import('./app'));
	});

	afterAll(() => {
		rmSync(clientDir, { recursive: true, force: true });
	});

	const user = mockUser;

	const loggedIn = buildAuth({
		listPermissions: () => Promise.resolve(['some_permission']),
	});

	const loggedOut = buildAuth({
		authenticate: () => Promise.resolve(undefined),
	});

	const loggedInWithoutAccess = buildAuth({
		hasAccess: () => Promise.resolve(false),
	});

	// The Skimlinks merchants' domains, which include the shop the article links to.
	const readSkimlinksDomains = () => Promise.resolve(new Set(['shop.example']));
	const reportServices = {
		getReport: () => Promise.resolve(undefined),
		listReports: () => Promise.resolve(undefined),
		getOutOfStock: () => Promise.resolve(undefined),
	};

	// CAPI's answer to a search, with one article that has one product button.
	const searchResponse = (page: number) => ({
		response: {
			currentPage: page,
			pages: 3,
			total: 250,
			results: [
				{
					id: 'thefilter/2026/oct/06/an-article',
					sectionId: 'thefilter',
					webPublicationDate: '2026-10-06T09:00:00Z',
					webTitle: 'An article',
					webUrl:
						'https://www.theguardian.com/thefilter/2026/oct/06/an-article',
					fields: { internalComposerCode: 'abc123' },
					blocks: {
						body: [
							{
								elements: [
									{
										type: 'link',
										linkTypeData: {
											url: 'https://shop.example/a-product',
											label: '£27 at Shop',
											linkType: 'product-button',
										},
									},
								],
							},
						],
					},
				},
			],
		},
	});

	// The article in searchResponse, as the tool returns it from CODE.
	const article = {
		id: 'thefilter/2026/oct/06/an-article',
		sectionId: 'thefilter',
		status: 'live',
		webPublicationDate: '2026-10-06T09:00:00Z',
		webTitle: 'An article',
		webUrl: 'https://www.theguardian.com/thefilter/2026/oct/06/an-article',
		composerUrl: 'https://composer.code.dev-gutools.co.uk/content/abc123',
		livePricing: false,
		ophanUrl:
			'https://dashboard.ophan.co.uk/info?capi-id=thefilter%2F2026%2Foct%2F06%2Fan-article',
		products: [
			{
				links: [
					{
						url: 'https://shop.example/a-product',
						label: '£27 at Shop',
						retailer: 'Shop',
						basePrice: { currencySymbol: '£', amount: 27 },
						kind: 'skimlinks' as const,
					},
				],
			},
		],
		linkCounts: { amazon: 0, skimlinks: 1, other: 0 },
	};

	// The article's one product link, with the directory's price for it.
	const withPrice = (product: Product) => [
		{
			links: [{ ...article.products[0]?.links[0], ...directoryPrice(product) }],
		},
	];

	const pricedProduct: Product = {
		productMerchantUrl: 'https://shop.example/a-product',
		region: 'GB',
		currency: 'GBP',
		price: 24.5,
		updatedAt: 1760000000000,
		updatedBy: 'skimlinks',
	};

	const directoryPrice = (product: Product) => ({
		currency: product.currency,
		price: product.price,
		updatedAt: product.updatedAt,
		updatedBy: product.updatedBy,
	});

	// A pricing table with these products. The directory has none of the articles'
	// products unless a test says otherwise. The rest of it is the mocked DynamoService,
	// so the manual override endpoints can use it too.
	const pricingTable = (products: Product[] = []) =>
		Object.assign(new DynamoService('TEST'), {
			getProductsByUrl: jest.fn<
				DatabaseServiceModule.DynamoService['getProductsByUrl']
			>(() => Promise.resolve(products)),
		});

	// CAPI, answering every search with searchResponse for the page asked for, and a
	// lookup of the article in it with that article. It has no other content.
	let capi: ReturnType<typeof stubCapi>;
	const stubCapi = () =>
		jest.spyOn(globalThis, 'fetch').mockImplementation((input) => {
			const url = new URL(input as string);
			if (url.pathname === '/search') {
				const page = url.searchParams.get('page');
				return Promise.resolve(Response.json(searchResponse(Number(page))));
			}
			if (url.pathname === `/${article.id}`) {
				const [content] = searchResponse(1).response.results;
				return Promise.resolve(Response.json({ response: { content } }));
			}
			return Promise.resolve(new Response('', { status: 404 }));
		});
	const capiRequests = () =>
		capi.mock.calls.map(([input]) => new URL(input as string));

	beforeEach(() => {
		capi = stubCapi();
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	const app = (
		auth: Auth = loggedIn,
		dynamoService: DatabaseServiceModule.DynamoService = pricingTable(),
	) =>
		createApp({
			clientDir,
			auth,
			stage: 'CODE',
			dynamoService,
			readSkimlinksDomains,
			...reportServices,
		});

	it.each([
		['/api/articles', 1],
		['/api/articles?page=2', 2],
	])('returns the articles for %s', async (url, page) => {
		const response = await request(app()).get(url);

		expect(response.status).toBe(200);
		expect(response.body).toEqual({
			articles: [article],
			currentPage: page,
			pages: 3,
			total: 250,
		});
	});

	it("searches the stage's CAPI with its key", async () => {
		await request(app()).get('/api/articles?page=2');

		const [search] = capiRequests();
		expect(search?.origin).toBe('https://content.code.dev-guardianapis.com');
		expect(search?.searchParams.get('api-key')).toBe('code-key');
		expect(search?.searchParams.get('page')).toBe('2');
	});

	describe('out of stock products', () => {
		const outOfStockApp = (getOutOfStock: () => Promise<unknown>) =>
			createApp({
				clientDir,
				auth: loggedIn,
				stage: 'CODE',
				dynamoService: pricingTable(),
				readSkimlinksDomains,
				...reportServices,
				getOutOfStock: getOutOfStock as never,
			});

		it('returns the out of stock products', async () => {
			const outOfStock = {
				products: [
					{ productMerchantUrl: 'https://shop.example/kettle', region: 'GB' },
				],
				articlesByProduct: {
					'https://shop.example/kettle': ['thefilter/kettles'],
				},
				composerUrls: {},
				readAt: 0,
			};
			const response = await request(
				outOfStockApp(() => Promise.resolve(outOfStock)),
			).get('/api/out-of-stock');

			expect(response.status).toBe(200);
			expect(response.body).toEqual(outOfStock);
		});

		it("is not found when they haven't been written yet", async () => {
			const response = await request(
				outOfStockApp(() => Promise.resolve('not-generated')),
			).get('/api/out-of-stock');

			expect(response.status).toBe(404);
			expect(response.body).toEqual({ error: 'not-generated' });
		});

		it("is an error when they can't be read", async () => {
			const response = await request(
				outOfStockApp(() => Promise.resolve(undefined)),
			).get('/api/out-of-stock');

			expect(response.status).toBe(500);
		});
	});

	describe('finding an article by its URL', () => {
		it.each([
			article.id,
			`/${article.id}`,
			article.webUrl,
			`${article.webUrl}?CMP=share_btn_url`,
		])('returns just the article at %s', async (path) => {
			const response = await request(app()).get(
				`/api/articles?${new URLSearchParams({ path }).toString()}`,
			);

			expect(response.status).toBe(200);
			expect(response.body).toEqual({
				articles: [article],
				currentPage: 1,
				pages: 1,
				total: 1,
			});
			const [lookup] = capiRequests();
			expect(lookup?.pathname).toBe(`/${article.id}`);
			expect(lookup?.searchParams.get('api-key')).toBe('code-key');
		});

		it("returns no articles when CAPI doesn't have one at the path", async () => {
			const response = await request(app()).get(
				'/api/articles?path=thefilter/2026/oct/06/not-an-article',
			);

			expect(response.status).toBe(200);
			expect(response.body).toEqual({
				articles: [],
				currentPage: 1,
				pages: 1,
				total: 0,
			});
		});

		it.each(['', 'thefilter', 'https://www.example.com/thefilter/a/b'])(
			"rejects %p, which isn't an article's URL or path",
			async (path) => {
				const response = await request(app()).get(
					`/api/articles?${new URLSearchParams({ path }).toString()}`,
				);

				expect(response.status).toBe(400);
				expect(capiRequests()).toEqual([]);
			},
		);
	});

	it("adds the directory's price to the articles' products", async () => {
		const dynamoService = pricingTable([pricedProduct]);

		const response = await request(app(loggedIn, dynamoService)).get(
			'/api/articles',
		);

		expect(response.status).toBe(200);
		// Only the products on the page are looked up.
		expect(dynamoService.getProductsByUrl).toHaveBeenCalledWith([
			'https://shop.example/a-product',
		]);
		expect(
			ArticlesPageSchema.parse(response.body).articles[0]?.products,
		).toEqual(withPrice(pricedProduct));
	});

	it('fails, hiding the details, when the product prices cannot be read', async () => {
		const failing = pricingTable();
		failing.getProductsByUrl.mockRejectedValue(new Error('secret details'));
		jest.spyOn(console, 'error').mockImplementation(() => {});

		const response = await request(app(loggedIn, failing)).get('/api/articles');

		expect(response.status).toBe(500);
		expect(response.text).toBe('Internal server error');
	});

	describe('with drafts', () => {
		const draft = {
			...article,
			id: 'thefilter/2026/oct/16/a-draft',
			status: 'draft' as const,
			webPublicationDate: undefined,
			webUrl: undefined,
		};
		const stubDrafts = () =>
			jest.fn<ListDrafts>(() => Promise.resolve([draft]));

		const appWithDrafts = (listDrafts: ListDrafts = stubDrafts()) =>
			createApp({
				clientDir,
				auth: loggedIn,
				stage: 'CODE',
				listDrafts,
				dynamoService: pricingTable([pricedProduct]),
				readSkimlinksDomains,
				...reportServices,
			});

		it('lists the drafts before the first page of live articles', async () => {
			const listDrafts = stubDrafts();

			const response = await request(appWithDrafts(listDrafts)).get(
				'/api/articles?section=thefilter',
			);

			expect(response.status).toBe(200);
			const page = ArticlesPageSchema.parse(response.body);
			expect(page.drafts?.map(({ id }) => id)).toEqual([draft.id]);
			expect(page.articles).toEqual([
				{ ...article, products: withPrice(pricedProduct) },
			]);
			expect(listDrafts).toHaveBeenCalledWith('thefilter');
		});

		it("adds the directory's prices to the drafts' products", async () => {
			const response = await request(appWithDrafts()).get('/api/articles');

			expect(
				ArticlesPageSchema.parse(response.body).drafts?.[0]?.products,
			).toEqual(withPrice(pricedProduct));
		});

		it('leaves the drafts off later pages', async () => {
			const listDrafts = stubDrafts();

			const response = await request(appWithDrafts(listDrafts)).get(
				'/api/articles?page=2',
			);

			expect(ArticlesPageSchema.parse(response.body).drafts).toBeUndefined();
			expect(ArticlesPageSchema.parse(response.body).articles).toHaveLength(1);
			expect(listDrafts).not.toHaveBeenCalled();
		});

		it('lists only the drafts given status=draft', async () => {
			const response = await request(appWithDrafts()).get(
				'/api/articles?status=draft',
			);

			const page = ArticlesPageSchema.parse(response.body);
			expect(page.drafts).toHaveLength(1);
			expect(page.articles).toEqual([]);
			expect(capi).not.toHaveBeenCalled();
		});

		it('lists only the live articles given status=live', async () => {
			const listDrafts = stubDrafts();

			const response = await request(appWithDrafts(listDrafts)).get(
				'/api/articles?status=live',
			);

			expect(ArticlesPageSchema.parse(response.body).drafts).toBeUndefined();
			expect(ArticlesPageSchema.parse(response.body).articles).toHaveLength(1);
			expect(listDrafts).not.toHaveBeenCalled();
		});

		it("lists only the stage's articles with live pricing given livePricing=true", async () => {
			const listDrafts = stubDrafts();

			const response = await request(appWithDrafts(listDrafts)).get(
				'/api/articles?livePricing=true',
			);

			expect(response.status).toBe(200);
			expect(ArticlesPageSchema.parse(response.body).drafts).toBeUndefined();
			expect(listDrafts).not.toHaveBeenCalled();
			// None of CAPI's articles are flagged, so only their fields are read.
			expect(ArticlesPageSchema.parse(response.body).articles).toEqual([]);
			expect(
				capiRequests().every(
					(search) =>
						search.searchParams.get('show-fields') === 'livePricingEnabled',
				),
			).toBe(true);
		});

		it('rejects a livePricing other than true', async () => {
			const response = await request(appWithDrafts()).get(
				'/api/articles?livePricing=false',
			);

			expect(response.status).toBe(400);
		});

		it("still lists the live articles when the drafts can't be read", async () => {
			jest.spyOn(console, 'error').mockImplementation(() => {});
			const failing = jest.fn<ListDrafts>(() =>
				Promise.reject(new Error('status 403')),
			);

			const response = await request(appWithDrafts(failing)).get(
				'/api/articles',
			);

			expect(response.status).toBe(200);
			expect(ArticlesPageSchema.parse(response.body).drafts).toBeUndefined();
			expect(ArticlesPageSchema.parse(response.body).articles).toHaveLength(1);
		});

		it('rejects an unknown status', async () => {
			const response = await request(appWithDrafts()).get(
				'/api/articles?status=published',
			);

			expect(response.status).toBe(400);
		});
	});

	it("leaves the drafts out when it can't list them", async () => {
		const response = await request(app()).get('/api/articles');

		expect(ArticlesPageSchema.parse(response.body).drafts).toBeUndefined();
	});

	it.each(['0', '-1', 'abc', '1.5', ''])('rejects page=%s', async (page) => {
		const response = await request(app()).get(`/api/articles?page=${page}`);

		expect(response.status).toBe(400);
	});

	it.each([
		['/api/articles?page=2', 'thefilter|thefilter-us'],
		['/api/articles?page=2&section=thefilter', 'thefilter'],
		['/api/articles?page=2&section=thefilter-us', 'thefilter-us'],
	])('passes the section from %s', async (url, section) => {
		await request(app()).get(url);

		const [search] = capiRequests();
		expect(search?.searchParams.get('section')).toBe(section);
		expect(search?.searchParams.get('page')).toBe('2');
	});

	it.each(['uk', 'us', 'sport', 'TheFilter', '', 'thefilter,thefilter-us'])(
		'rejects section=%s',
		async (section) => {
			const response = await request(app()).get(
				`/api/articles?section=${section}`,
			);

			expect(response.status).toBe(400);
		},
	);

	describe('links CSV', () => {
		const csv = (query: Partial<Record<string, string>>) =>
			request(app()).get('/api/links.csv').query(query);

		it.each([article.id, article.webUrl])(
			"downloads a CSV of the links in the body of the article at %s, from the stage's CAPI",
			async (path) => {
				const response = await csv({ path });

				expect(response.status).toBe(200);
				expect(response.headers['content-type']).toBe(
					'text/csv; charset=utf-8',
				);
				expect(response.headers['content-disposition']).toBe(
					'attachment; filename=an-article-links.csv',
				);
				expect(response.text.split('\n')).toEqual([
					expect.stringContaining('"External Link"'),
					expect.stringContaining('"https://shop.example/a-product","Yes"'),
				]);
				const [lookup] = capiRequests();
				expect(lookup?.origin).toBe(
					'https://content.code.dev-guardianapis.com',
				);
			},
		);

		it("doesn't fetch the article's page from the site", async () => {
			await csv({ path: article.id });

			expect(
				capiRequests().every(
					(url) => url.origin === 'https://content.code.dev-guardianapis.com',
				),
			).toBe(true);
		});

		it.each([{}, { path: 'not a path' }])('refuses %j', async (query) => {
			const response = await csv(query);

			expect(response.status).toBe(400);
		});

		it("says when there's no article at the path", async () => {
			const response = await csv({ path: 'thefilter/2026/oct/06/missing' });

			expect(response.status).toBe(404);
		});

		it("fails when the Skimlinks domains can't be read", async () => {
			const response = await request(
				createApp({
					clientDir,
					auth: loggedIn,
					stage: 'CODE',
					dynamoService: pricingTable(),
					readSkimlinksDomains: () => Promise.resolve(undefined),
					...reportServices,
				}),
			)
				.get('/api/links.csv')
				.query({ path: article.id });

			expect(response.status).toBe(503);
		});
	});

	it('returns the logged-in user and their permissions', async () => {
		const response = await request(app()).get('/api/auth');

		expect(response.status).toBe(200);
		expect(response.body).toEqual({
			user,
			permissions: ['some_permission'],
		});
	});

	it('returns an auth response the client accepts', async () => {
		const response = await request(app()).get('/api/auth');

		expect(AuthResponseSchema.safeParse(response.body).success).toBe(true);
	});

	it('passes the request cookies to authenticate', async () => {
		let receivedCookies: string | undefined;
		const auth = buildAuth({
			authenticate: (cookieHeader) => {
				receivedCookies = cookieHeader;
				return Promise.resolve(user);
			},
		});

		await request(app(auth)).get('/').set('Cookie', 'gutoolsAuth-assym=abc');

		expect(receivedCookies).toBe('gutoolsAuth-assym=abc');
	});

	it.each(['/', '/some/deep/link?q=1', '/assets/index-abc123.js'])(
		'redirects logged-out users to login from %s, returning them afterwards',
		async (url) => {
			const response = await request(app(loggedOut))
				.get(url)
				.set('Host', 'tool.example.com');

			expect(response.status).toBe(302);
			expect(response.headers.location).toBe(
				`https://login.example.com/login?returnUrl=${encodeURIComponent(`https://tool.example.com${url}`)}`,
			);
		},
	);

	it.each(['/api/auth', '/api/articles', '/api/unknown'])(
		'returns 401 rather than redirecting for %s when logged out',
		async (url) => {
			const response = await request(app(loggedOut)).get(url);

			expect(response.status).toBe(401);
		},
	);

	it.each(['/', '/assets/index-abc123.js'])(
		'tells logged-in users without access that they lack permission at %s',
		async (url) => {
			const response = await request(app(loggedInWithoutAccess)).get(url);

			expect(response.status).toBe(403);
			expect(response.text).toBe(
				"You don't have permission to access the affiliate products tool.",
			);
		},
	);

	it.each(['/api/auth', '/api/articles'])(
		'returns 403 from %s for logged-in users without access',
		async (url) => {
			const response = await request(app(loggedInWithoutAccess)).get(url);

			expect(response.status).toBe(403);
			expect(response.body).toEqual({
				error:
					"You don't have permission to access the affiliate products tool.",
			});
		},
	);

	it('hides error details from users', async () => {
		const failing = buildAuth({
			authenticate: () => Promise.reject(new Error('secret details')),
		});
		jest.spyOn(console, 'error').mockImplementation(() => {});

		const response = await request(app(failing)).get('/');

		expect(response.status).toBe(500);
		expect(response.text).toBe('Internal server error');
	});

	it('returns 404 for unknown API paths rather than the app', async () => {
		const response = await request(app()).get('/api/unknown');

		expect(response.status).toBe(404);
		expect(response.text).not.toContain('<div id="root">');
	});

	it.each(['/', '/some/deep/link'])('serves the app at %s', async (url) => {
		const response = await request(app()).get(url);

		expect(response.status).toBe(200);
		expect(response.headers['content-type']).toContain('text/html');
		expect(response.headers['cache-control']).toBe('no-cache');
		expect(response.text).toContain('<div id="root">');
	});

	it('serves the app when given a relative client directory', async () => {
		const relativeClientDir = path.relative(process.cwd(), clientDir);
		const response = await request(
			createApp({
				clientDir: relativeClientDir,
				auth: loggedIn,
				stage: 'CODE',
				dynamoService: pricingTable(),
				readSkimlinksDomains,
				...reportServices,
			}),
		).get('/some/deep/link');

		expect(response.status).toBe(200);
		expect(response.text).toContain('<div id="root">');
	});

	it('serves hashed assets with a long-lived cache', async () => {
		const response = await request(app()).get('/assets/index-abc123.js');

		expect(response.status).toBe(200);
		expect(response.headers['content-type']).toContain('javascript');
		expect(response.headers['cache-control']).toContain('immutable');
	});

	it('sets a manual override and updates the product', async () => {
		const product = {
			productMerchantUrl: 'https://shop.example.com/products/123',
			currency: 'GBP',
			price: 10,
			region: 'GB',
			updatedAt: 1,
			updatedBy: 'shopify',
		};
		mockGetProductPrice.mockResolvedValueOnce(product);
		mockReplaceProduct.mockResolvedValueOnce(true);
		const now = Date.parse('2026-10-13T12:00:00.000Z');
		const dateNow = jest.spyOn(Date, 'now').mockReturnValue(now);

		const response = await request(app()).post('/api/manualOverride').send({
			productMerchantUrl: product.productMerchantUrl,
			currency: 'GBP',
			price: 12,
			expiryDate: '2030-01-01T00:00:00.000Z',
		});

		expect(response.status).toBe(204);
		expect(mockGetProductPrice).toHaveBeenCalledWith(
			product.productMerchantUrl,
		);
		try {
			// Send the POST request and make the existing assertions.
			expect(mockReplaceProduct.mock.calls[0]?.[0]).toEqual(
				expect.objectContaining({
					...product,
					price: 12,
					expiresAt: Date.parse('2030-01-01T00:00:00.000Z'),
					updatedBy: 'manualOverride',
					updatedAt: now,
				}),
			);
		} finally {
			dateNow.mockRestore();
		}
	});

	it("adds a draft's product to the directory with the price set for it", async () => {
		mockGetProductPrice.mockResolvedValueOnce(undefined);
		mockReplaceProduct.mockResolvedValueOnce(true);

		const response = await request(app()).post('/api/manualOverride').send({
			productMerchantUrl: 'https://shop.example.com/products/new',
			currency: 'USD',
			price: 30,
			region: 'US',
		});

		expect(response.status).toBe(204);
		expect(mockReplaceProduct.mock.calls[0]?.[0]).toEqual(
			expect.objectContaining({
				productMerchantUrl: 'https://shop.example.com/products/new',
				region: 'US',
				price: 30,
				currency: 'USD',
				updatedBy: 'manualOverride',
			}),
		);
	});

	it("doesn't add a product without its region", async () => {
		mockGetProductPrice.mockResolvedValueOnce(undefined);

		const response = await request(app()).post('/api/manualOverride').send({
			productMerchantUrl: 'https://shop.example.com/products/new',
			currency: 'GBP',
			price: 30,
		});

		expect(response.status).toBe(404);
		expect(mockReplaceProduct).not.toHaveBeenCalled();
	});

	it("keeps a stored product's region when a region is sent", async () => {
		mockGetProductPrice.mockResolvedValueOnce({
			productMerchantUrl: 'https://shop.example.com/products/123',
			region: 'GB',
		});
		mockReplaceProduct.mockResolvedValueOnce(true);

		await request(app()).post('/api/manualOverride').send({
			productMerchantUrl: 'https://shop.example.com/products/123',
			currency: 'GBP',
			price: 30,
			region: 'US',
		});

		expect(mockReplaceProduct.mock.calls[0]?.[0]).toEqual(
			expect.objectContaining({ region: 'GB', price: 30 }),
		);
	});

	it('adds a removed product back when a draft sets its price', async () => {
		mockGetProductPrice.mockResolvedValueOnce({
			productMerchantUrl: 'https://shop.example.com/products/123',
			region: 'GB',
			removed: 'true',
			removedAt: 1,
		});
		mockReplaceProduct.mockResolvedValueOnce(true);

		const response = await request(app()).post('/api/manualOverride').send({
			productMerchantUrl: 'https://shop.example.com/products/123',
			currency: 'USD',
			price: 30,
			region: 'US',
		});

		expect(response.status).toBe(204);
		const saved = mockReplaceProduct.mock.calls[0]?.[0];
		expect(saved).toMatchObject({ region: 'US', price: 30 });
		expect(saved).not.toHaveProperty('removed');
		expect(saved).not.toHaveProperty('removedAt');
	});

	it("doesn't set a price on a removed product without its region", async () => {
		mockGetProductPrice.mockResolvedValueOnce({
			productMerchantUrl: 'https://shop.example.com/products/123',
			region: 'GB',
			removed: 'true',
		});

		const response = await request(app()).post('/api/manualOverride').send({
			productMerchantUrl: 'https://shop.example.com/products/123',
			currency: 'GBP',
			price: 30,
		});

		expect(response.status).toBe(404);
		expect(mockReplaceProduct).not.toHaveBeenCalled();
	});

	it('rejects malformed manual override input', async () => {
		const response = await request(app()).post('/api/manualOverride').send({
			productMerchantUrl: 'https://shop.example.com/products/123',
			currency: 'GBP',
			price: 'not-a-number',
		});

		expect(response.status).toBe(400);
		expect(mockGetProductPrice).not.toHaveBeenCalled();
		expect(mockReplaceProduct).not.toHaveBeenCalled();
	});

	it('returns 401 for an unauthenticated manual override request', async () => {
		const response = await request(app(loggedOut))
			.post('/api/manualOverride')
			.send({
				productMerchantUrl: 'https://shop.example.com/products/123',
				currency: 'GBP',
				price: 12,
			});

		expect(response.status).toBe(401);
		expect(mockGetProductPrice).not.toHaveBeenCalled();
		expect(mockReplaceProduct).not.toHaveBeenCalled();
	});

	it("doesn't set a manual price on a disabled product", async () => {
		mockGetProductPrice.mockResolvedValueOnce({
			productMerchantUrl: 'https://shop.example.com/products/123',
			region: 'GB',
			disabled: 'true',
		});

		const response = await request(app()).post('/api/manualOverride').send({
			productMerchantUrl: 'https://shop.example.com/products/123',
			currency: 'GBP',
			price: 12,
		});

		expect(response.status).toBe(409);
		expect(mockReplaceProduct).not.toHaveBeenCalled();
	});

	it("disables a product, keeping the price providers' price", async () => {
		const product = {
			productMerchantUrl: 'https://shop.example.com/products/123',
			currency: 'GBP',
			price: 10,
			region: 'GB',
			updatedAt: 1,
			updatedBy: 'shopify',
		};
		mockGetProductPrice.mockResolvedValueOnce(product);
		mockReplaceProduct.mockResolvedValueOnce(true);

		const response = await request(app())
			.post('/api/disabledPrice')
			.send({ productMerchantUrl: product.productMerchantUrl });

		expect(response.status).toBe(204);
		expect(mockReplaceProduct.mock.calls[0]?.[0]).toEqual({
			...product,
			disabled: 'true',
		});
	});

	it("removes a product's manual price when disabling it", async () => {
		mockGetProductPrice.mockResolvedValueOnce({
			productMerchantUrl: 'https://shop.example.com/products/123',
			currency: 'GBP',
			price: 12,
			region: 'GB',
			expiresAt: Date.parse('2030-01-01T00:00:00.000Z'),
			updatedAt: 1,
			updatedBy: 'manualOverride',
		});
		mockReplaceProduct.mockResolvedValueOnce(true);
		const now = Date.parse('2026-12-15T12:00:00.000Z');
		const dateNow = jest.spyOn(Date, 'now').mockReturnValue(now);

		try {
			const response = await request(app()).post('/api/disabledPrice').send({
				productMerchantUrl: 'https://shop.example.com/products/123',
			});

			expect(response.status).toBe(204);
			const saved = mockReplaceProduct.mock.calls[0]?.[0];
			expect(saved).toEqual({
				productMerchantUrl: 'https://shop.example.com/products/123',
				region: 'GB',
				updatedAt: now,
				updatedBy: 'manualOverrideRemoved',
				disabled: 'true',
			});
		} finally {
			dateNow.mockRestore();
		}
	});

	it("adds a draft's product to the directory, disabled", async () => {
		mockGetProductPrice.mockResolvedValueOnce(undefined);
		mockReplaceProduct.mockResolvedValueOnce(true);

		const response = await request(app()).post('/api/disabledPrice').send({
			productMerchantUrl: 'https://shop.example.com/products/new',
			region: 'US',
		});

		expect(response.status).toBe(204);
		expect(mockReplaceProduct.mock.calls[0]?.[0]).toEqual({
			productMerchantUrl: 'https://shop.example.com/products/new',
			region: 'US',
			disabled: 'true',
		});
	});

	it("doesn't disable a product the directory doesn't have, without its region", async () => {
		mockGetProductPrice.mockResolvedValueOnce(undefined);

		const response = await request(app())
			.post('/api/disabledPrice')
			.send({ productMerchantUrl: 'https://shop.example.com/products/new' });

		expect(response.status).toBe(404);
		expect(mockReplaceProduct).not.toHaveBeenCalled();
	});

	it("enables a disabled product, keeping the price providers' price", async () => {
		const product = {
			productMerchantUrl: 'https://shop.example.com/products/123',
			currency: 'GBP',
			price: 10,
			region: 'GB',
			updatedAt: 1,
			updatedBy: 'shopify',
		};
		mockGetProductPrice.mockResolvedValueOnce({ ...product, disabled: 'true' });
		mockReplaceProduct.mockResolvedValueOnce(true);

		const response = await request(app())
			.delete('/api/disabledPrice')
			.send({ productMerchantUrl: product.productMerchantUrl });

		expect(response.status).toBe(204);
		const saved = mockReplaceProduct.mock.calls[0]?.[0];
		expect(saved).toEqual(product);
		expect(saved?.disabled).toBeUndefined();
	});

	it("doesn't enable a removed product", async () => {
		mockGetProductPrice.mockResolvedValueOnce({
			productMerchantUrl: 'https://shop.example.com/products/123',
			region: 'GB',
			removed: 'true',
			disabled: 'true',
		});

		const response = await request(app())
			.delete('/api/disabledPrice')
			.send({ productMerchantUrl: 'https://shop.example.com/products/123' });

		expect(response.status).toBe(404);
		expect(mockReplaceProduct).not.toHaveBeenCalled();
	});

	it('rejects a malformed disable request', async () => {
		const response = await request(app())
			.post('/api/disabledPrice')
			.send({ productMerchantUrl: 123 });

		expect(response.status).toBe(400);
		expect(mockGetProductPrice).not.toHaveBeenCalled();
	});

	it.each([
		['disables', 'post', 'true'],
		['enables', 'delete', undefined],
	] as const)(
		"%s a Skimlinks link's product under its retailer's URL",
		async (_action, method, disabled) => {
			const retailUrl = 'https://shop.example.com/products/123';
			const product: Product = {
				productMerchantUrl: retailUrl,
				region: 'GB',
				...(method === 'delete' && { disabled: 'true' }),
			};
			mockGetProductPrice.mockResolvedValueOnce(product);
			mockReplaceProduct.mockResolvedValueOnce(true);

			const skimlinksUrl = `https://go.skimresources.com/?id=1&url=${encodeURIComponent(retailUrl)}`;
			const response = await request(app())[method]('/api/disabledPrice').send({
				productMerchantUrl: skimlinksUrl,
			});

			expect(response.status).toBe(204);
			expect(mockGetProductPrice).toHaveBeenCalledWith(retailUrl);
			expect(mockReplaceProduct).toHaveBeenCalledWith(
				{ productMerchantUrl: retailUrl, region: 'GB', disabled },
				product,
			);
		},
	);

	it.each([
		['disabling', 'post', '/api/disabledPrice', {}],
		['enabling', 'delete', '/api/disabledPrice', { disabled: 'true' }],
		['setting a manual price', 'post', '/api/manualOverride', {}],
	] as const)(
		'refuses %s a product that changed while it was being saved',
		async (_action, method, path, stored) => {
			const product: Product = {
				productMerchantUrl: 'https://shop.example.com/products/123',
				region: 'GB',
				updatedAt: 1,
				...stored,
			};
			mockGetProductPrice.mockResolvedValueOnce(product);
			mockReplaceProduct.mockResolvedValueOnce(false);

			const response = await request(app())[method](path).send({
				productMerchantUrl: product.productMerchantUrl,
				currency: 'GBP',
				price: 12,
			});

			expect(response.status).toBe(409);
			expect(response.body).toEqual({
				error: 'The product changed while this was being saved. Try again.',
			});
			// Only written if the product is still as it was read.
			expect(mockReplaceProduct.mock.calls[0]?.[1]).toEqual(product);
		},
	);

	const previewRequest = {
		products: [
			{
				productMerchantUrl: 'https://amazon.com/dp/123',
				region: 'GB',
			},
		],
	};

	it('returns preview prices', async () => {
		const pricedProduct = {
			productMerchantUrl: 'https://amazon.com/dp/123',
			region: 'GB' as Region,
			price: 12.5,
			currency: 'GBP',
			updatedBy: 'amazon',
		};
		mockAmazonRefreshPrices.mockResolvedValueOnce({
			updated: [pricedProduct],
			notUpdated: [],
		});
		mockUpdateProducts.mockResolvedValueOnce({ skipped: [] });

		const response = await request(app())
			.post('/api/preview')
			.send(previewRequest);

		expect(response.status).toBe(200);
		expect(response.body).toEqual([pricedProduct]);
		expect(mockAmazonRefreshPrices).toHaveBeenCalledWith(
			previewRequest.products.map((product) => ({
				product,
				retailerUrl: product.productMerchantUrl,
			})),
		);
		expect(mockUpdateProducts).toHaveBeenCalledWith({
			items: [pricedProduct],
		});
	});

	it('returns 400 for malformed preview input', async () => {
		const response = await request(app())
			.post('/api/preview')
			.send({
				products: [
					{ productMerchantUrl: 'https://amazon.com/dp/123', region: 'XX' },
				],
			});

		expect(response.status).toBe(400);
		expect(mockAmazonRefreshPrices).not.toHaveBeenCalled();
		expect(mockShopifyRefreshPrices).not.toHaveBeenCalled();
		expect(mockUpdateProducts).not.toHaveBeenCalled();
	});

	describe('Composer embed', () => {
		it('previews and saves products that are not in the directory', async () => {
			const amazonUrl = 'https://www.amazon.co.uk/dp/B0EXAMPLE15';
			const previewedAmazon: Product = {
				productMerchantUrl: amazonUrl,
				region: 'GB',
				price: 479,
				currency: 'GBP',
				updatedAt: 1760000000000,
				updatedBy: 'amazon',
			};
			mockAmazonRefreshPrices.mockImplementationOnce((requests) =>
				Promise.resolve({
					updated: [
						{
							...requests[0]!.product,
							price: previewedAmazon.price,
							currency: previewedAmazon.currency,
							updatedAt: previewedAmazon.updatedAt,
							updatedBy: previewedAmazon.updatedBy,
						},
					],
					notUpdated: [],
				}),
			);

			const response = await request(app())
				.post('/api/embed/products')
				.send({ region: 'GB', urls: [amazonUrl] });

			expect(response.status).toBe(200);
			expect(mockAmazonRefreshPrices).toHaveBeenCalledWith([
				{
					product: { productMerchantUrl: amazonUrl, region: 'GB' },
					retailerUrl: amazonUrl,
				},
			]);
			expect(mockUpdateProducts).toHaveBeenCalledWith({
				items: [previewedAmazon],
			});
			const body = EmbedProductsResponseSchema.parse(response.body);
			expect(body.prices[amazonUrl]).toMatchObject({
				price: 479,
			});
			expect(body.prices[amazonUrl]?.notInDirectory).toBeUndefined();
		});

		it("returns the directory's price for each URL the embed sends", async () => {
			const argosUrl = 'https://www.argos.co.uk/product/example-shark';
			const response = await request(
				app(
					loggedIn,
					pricingTable([
						{
							productMerchantUrl: argosUrl,
							region: 'GB',
							price: 179,
							currency: 'GBP',
						},
					]),
				),
			)
				.post('/api/embed/products')
				.send({ region: 'GB', urls: [argosUrl] });

			expect(response.status).toBe(200);
			const body = EmbedProductsResponseSchema.parse(response.body);
			expect(body.prices).toEqual({
				[argosUrl]: { price: 179, currency: 'GBP' },
			});
		});

		it('rejects a message it can not read', async () => {
			const response = await request(app())
				.post('/api/embed/products')
				.send({ region: 'GB', urls: 'https://www.amazon.co.uk' });

			expect(response.status).toBe(400);
		});

		it("tells a logged-out embed it isn't logged in", async () => {
			const response = await request(app(loggedOut))
				.post('/api/embed/products')
				.send({ region: 'GB', urls: [] });

			expect(response.status).toBe(401);
		});

		it('lets only Composer frame the embed', async () => {
			const response = await request(app()).get('/embed');

			expect(response.status).toBe(200);
			expect(response.headers['content-security-policy']).toBe(
				'frame-ancestors https://composer.code.dev-gutools.co.uk https://composer.local.dev-gutools.co.uk',
			);
		});

		it("doesn't limit framing anywhere else", async () => {
			const response = await request(app()).get('/');

			expect(response.headers['content-security-policy']).toBeUndefined();
		});

		it('links a logged-out editor to login in a new tab, rather than redirecting the frame', async () => {
			const response = await request(app(loggedOut))
				.get('/embed')
				.set('Host', 'affiliate-products.code.dev-gutools.co.uk');

			expect(response.status).toBe(401);
			expect(response.headers['content-security-policy']).toMatch(
				/^frame-ancestors /,
			);
			expect(response.text).toContain('target="_blank"');
			expect(response.text).toContain(
				`https://login.example.com/login?returnUrl=${encodeURIComponent('https://affiliate-products.code.dev-gutools.co.uk/')}`,
			);
		});
	});
});
