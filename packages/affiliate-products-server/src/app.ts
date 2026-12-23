import path from 'path';
import { articlePath } from '@common/articlePath';
import { getCapiBaseUrl } from '@common/config';
import type { DynamoService } from '@common/database-service';
import { composerOriginsForStage } from '@common/embed';
import type { ArticlesPage, AuthResponse, User } from '@common/tool-models';
import { ArticleStatusSchema, SectionSchema } from '@common/tool-models';
import { ProductsUpdater } from '@price-update/ProductsUpdater';
import type { NextFunction, Request, Response } from 'express';
import express from 'express';
import { z } from 'zod';
import {
	createCapiArticle,
	createCapiArticleLinks,
	createCapiArticles,
	getComposerBaseUrl,
} from './capi';
import {
	handleDisableRequest,
	handleEnableRequest,
} from './disabled-price/disabledPriceHandlers';
import { embedProducts } from './embedProducts';
import { linksCsv, shortTitle } from './linkCounts';
import {
	handleOverrideDeleteRequest,
	handleOverrideRequest,
} from './manual-override/manualOverrideHandlers';
import type { GetOutOfStockProducts } from './out-of-stock';
import { notGenerated } from './out-of-stock';
import { handlePreviewRequest } from './preview/previewRequestHandler';
import type { GetPriceReport, ListPriceReports } from './price-reports';
import {
	attachProductPrices,
	createProductPrices,
	productUrls,
} from './productPrices';
import type {
	Auth,
	GetArticle,
	ListDrafts,
	ReadSkimlinksDomains,
} from './types';

const noAccessMessage =
	"You don't have permission to access the affiliate products tool.";

const readStage = ({
	stage,
	listDrafts,
	dynamoService,
	readSkimlinksDomains,
}: {
	stage: string;
	listDrafts?: ListDrafts;
	dynamoService: DynamoService;
	readSkimlinksDomains: ReadSkimlinksDomains;
}) => {
	const capi = {
		baseUrl: getCapiBaseUrl(stage),
		composerBaseUrl: getComposerBaseUrl(stage),
		readSkimlinksDomains,
	};
	return {
		listDrafts,
		listArticles: createCapiArticles(capi),
		getArticle: createCapiArticle(capi),
		getArticleLinks: createCapiArticleLinks(capi),
		getProductPrices: createProductPrices((urls) =>
			dynamoService.getProductsByUrl(urls),
		),
	};
};

/** The article path in a query parameter, an article's URL or path, if it is one. */
const readArticlePath = (param: unknown) =>
	typeof param === 'string' ? articlePath(param) : undefined;

/** The article at a path as a page of its own, with no articles if there isn't one. */
const findArticle = async (
	getArticle: GetArticle,
	path: string,
): Promise<ArticlesPage> => {
	const article = await getArticle(path);
	return {
		articles: article ? [article] : [],
		currentPage: 1,
		pages: 1,
		total: article ? 1 : 0,
	};
};

const noArticles: ArticlesPage = {
	articles: [],
	currentPage: 1,
	pages: 0,
	total: 0,
};

/**
 * The drafts, or undefined if they can't be read, so that the live articles are still
 * listed when the drafts can't be.
 */
const readDrafts = async (
	listDrafts: ListDrafts | undefined,
	section: Parameters<ListDrafts>[0],
) => {
	if (!listDrafts) {
		return undefined;
	}
	try {
		return await listDrafts(section);
	} catch (error) {
		console.error(error);
		return undefined;
	}
};

const escapeHtml = (text: string) =>
	text.replace(
		/[&<>"]/g,
		(char) =>
			({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] ?? char,
	);

/**
 * What the embed shows to an editor who isn't logged in. Panda's login page can't be
 * shown in Composer's iframe, so it's opened in a new tab instead.
 */
const embedLoginPage = (loginUrl: string) => `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Log in to the affiliate products tool</title></head>
<body style="font-family: system-ui, sans-serif; font-size: 14px; margin: 12px;">
<p><a href="${escapeHtml(loginUrl)}" target="_blank" rel="noreferrer">Log in to the affiliate products tool</a> to see live prices for this article's products.</p>
<p>Then reload this panel.</p>
</body>
</html>`;

/**
 * Serves the affiliate-products-client build and its API from a single origin,
 * so the page and the API sit behind the same auth middleware.
 */
export function createApp({
	clientDir,
	auth,
	stage,
	listDrafts,
	dynamoService,
	readSkimlinksDomains,
	getReport,
	listReports,
	getOutOfStock,
}: {
	clientDir: string;
	auth: Auth;
	/** The stage whose CAPI, Composer and pricing table the articles come from by default. */
	stage: string;
	listDrafts?: ListDrafts;
	dynamoService: DynamoService;
	/** The Skimlinks merchants' domains, for sorting the links in articles. */
	readSkimlinksDomains: ReadSkimlinksDomains; /** Function to get a price report by key */
	getReport: GetPriceReport;
	listReports: ListPriceReports;
	/** Every product that's out of stock now, with the articles each is in. */
	getOutOfStock: GetOutOfStockProducts;
}) {
	const productsUpdater = new ProductsUpdater(dynamoService);

	const app = express();
	// The body must be parsed before any async middleware. In Lambda, serverless-express's
	// request looks finished after a tick, so express.json would skip it, leaving req.body
	// as the raw Buffer.

	app.use(express.json());

	// Only Composer may show the embed in a frame.
	const embedFrameAncestors = `frame-ancestors ${composerOriginsForStage(stage).join(' ')}`;
	app.use('/embed', (_req, res, next) => {
		res.setHeader('Content-Security-Policy', embedFrameAncestors);
		next();
	});

	const stageData = readStage({
		stage,
		listDrafts,
		dynamoService,
		readSkimlinksDomains,
	});

	app.use(async (req, res, next) => {
		const isApiRequest = req.path.startsWith('/api/');

		const user = await auth.authenticate(req.header('Cookie'));
		if (!user) {
			// The client can't follow a redirect to the login page from a fetch, so it's told instead.
			if (isApiRequest) {
				return res.status(401).json({ error: 'Not authenticated' });
			}
			if (req.path === '/embed') {
				const returnUrl = `https://${req.get('host')}/`;
				return res
					.status(401)
					.type('html')
					.send(
						embedLoginPage(
							`${auth.loginUrl}?returnUrl=${encodeURIComponent(returnUrl)}`,
						),
					);
			}
			const returnUrl = `https://${req.get('host')}${req.originalUrl}`;
			return res.redirect(
				`${auth.loginUrl}?returnUrl=${encodeURIComponent(returnUrl)}`,
			);
		}

		if (!(await auth.hasAccess({ email: user.email, auth }))) {
			return isApiRequest
				? res.status(403).json({ error: noAccessMessage })
				: res.status(403).send(noAccessMessage);
		}

		res.locals.user = user;
		next();
	});

	app.get('/api/auth', async (_req, res) => {
		const user = res.locals.user as User;
		const permissions = await auth.listPermissions(user.email);
		const body: AuthResponse = { user, permissions };
		res.json(body);
	});

	app.get('/api/articles', async (req, res) => {
		const { page = '1' } = req.query;
		if (typeof page !== 'string' || !/^[1-9]\d*$/.test(page)) {
			res.status(400).json({ error: 'page must be a positive integer' });
			return;
		}
		const section = SectionSchema.optional().safeParse(req.query.section);
		if (!section.success) {
			res.status(400).json({
				error: `section must be one of ${SectionSchema.options.join(', ')}`,
			});
			return;
		}
		// An article's URL or path, to show just that article rather than a page of them.
		const path = readArticlePath(req.query.path);
		if (req.query.path !== undefined && !path) {
			res.status(400).json({ error: "path must be an article's URL or path" });
			return;
		}
		const status = ArticleStatusSchema.optional().safeParse(req.query.status);
		if (!status.success) {
			res.status(400).json({
				error: `status must be one of ${ArticleStatusSchema.options.join(', ')}`,
			});
			return;
		}
		// Just the articles with live pricing, which are all published.
		const livePricing = z
			.literal('true')
			.optional()
			.safeParse(req.query.livePricing);
		if (!livePricing.success) {
			res.status(400).json({ error: 'livePricing must be true, or left out' });
			return;
		}
		const onlyLivePricing = livePricing.data === 'true';
		// The drafts come before the live articles, so they're only on the first page.
		const showDrafts =
			!path &&
			!onlyLivePricing &&
			(status.data === 'draft' || (status.data === undefined && page === '1'));
		const showLive = status.data !== 'draft';
		const [drafts, livePage] = await Promise.all([
			showDrafts
				? readDrafts(stageData.listDrafts, section.data)
				: Promise.resolve(undefined),
			path
				? findArticle(stageData.getArticle, path)
				: showLive
					? stageData.listArticles(Number(page), section.data, onlyLivePricing)
					: Promise.resolve(noArticles),
		]);
		const articlesPage: ArticlesPage = drafts
			? { drafts, ...livePage }
			: livePage;
		const productPrices = await stageData.getProductPrices(
			productUrls(articlesPage),
		);
		res.json(attachProductPrices(articlesPage, productPrices));
	});

	// The bookmarklet's CSV of the external links in an article's body.
	app.get('/api/links.csv', async (req, res) => {
		const path = readArticlePath(req.query.path);
		if (!path) {
			res.status(400).json({ error: "path must be an article's URL or path" });
			return;
		}
		const [article, skimlinksDomains] = await Promise.all([
			stageData.getArticleLinks(path),
			readSkimlinksDomains(),
		]);
		if (!article) {
			res.status(404).json({ error: 'There is no article at that path' });
			return;
		}
		if (!skimlinksDomains) {
			res.status(503).json({ error: "The Skimlinks domains couldn't be read" });
			return;
		}
		res.attachment(`${shortTitle(article.webUrl)}-links.csv`);
		res.type('text/csv; charset=utf-8');
		res.send(linksCsv(article, skimlinksDomains));
	});

	app.post('/api/manualOverride', async (req, res) => {
		// ToDo: check user has permission to perform this
		const result = await handleOverrideRequest(req.body, dynamoService);
		if (!result.ok) {
			return res.status(result.status).json({ error: result.error });
		}
		return res.sendStatus(204);
	});

	app.delete('/api/manualOverride', async (req, res) => {
		// ToDo: check user has permission to perform this
		const result = await handleOverrideDeleteRequest(req.body, dynamoService);
		if (!result.ok) {
			return res.status(result.status).json({ error: result.error });
		}
		return res.sendStatus(204);
	});

	// Stops a product's price being used in articles, removing any manual price.
	app.post('/api/disabledPrice', async (req, res) => {
		const result = await handleDisableRequest(req.body, dynamoService);
		if (!result.ok) {
			return res.status(result.status).json({ error: result.error });
		}
		return res.sendStatus(204);
	});

	// Lets articles use a disabled product's price again.
	app.delete('/api/disabledPrice', async (req, res) => {
		const result = await handleEnableRequest(req.body, dynamoService);
		if (!result.ok) {
			return res.status(result.status).json({ error: result.error });
		}
		return res.sendStatus(204);
	});

	app.post('/api/preview', async (req, res) => {
		const result = await handlePreviewRequest(req.body, productsUpdater);
		if (!result.ok) {
			return res.status(result.status).json({ error: result.error });
		}
		return res.status(200).json(result.products);
	});

	// The products in a draft that Composer has sent to the embed, with their prices.
	app.post('/api/embed/products', async (req, res) => {
		const result = await embedProducts(
			req.body,
			(urls) => dynamoService.getProductsByUrl(urls),
			(products) => productsUpdater.getPreviewPrices(products),
		);
		if (!result.ok) {
			return res.status(400).json({ error: result.error });
		}
		return res.json(result.body);
	});

	// List all price reports for the current stage
	app.get('/api/price-reports', async (_req, res) => {
		try {
			const reports = await listReports(stage);
			if (!reports) {
				return res.status(500).json({ error: 'Failed to list price reports' });
			}
			return res.json(Array.from(reports));
		} catch (error) {
			console.error('Error listing price reports:', error);
			return res.status(500).json({ error: 'Failed to list price reports' });
		}
	});

	// Get a specific price report by key
	app.get('/api/price-reports/:key', async (req, res) => {
		try {
			const report = await getReport(req.params.key);
			if (!report) {
				return res.status(404).json({ error: 'Price report not found' });
			}
			return res.json(report);
		} catch (error) {
			console.error('Error getting price report:', error);
			return res.status(500).json({ error: 'Failed to get price report' });
		}
	});

	// Every product in the directory that's out of stock, as of the day's price update, with
	// the articles each is in.
	app.get('/api/out-of-stock', async (_req, res) => {
		const outOfStock = await getOutOfStock();
		if (outOfStock === notGenerated) {
			// Until the price report lambda first runs after a deploy, or a stage's file is lost.
			return res.status(404).json({ error: notGenerated });
		}
		if (!outOfStock) {
			return res
				.status(500)
				.json({ error: 'Failed to read the out of stock products' });
		}
		return res.json(outOfStock);
	});

	// Unknown API paths shouldn't fall through to the SPA's index.html.
	app.use('/api', (_req, res) => {
		res.status(404).json({ error: 'Not found' });
	});

	// Vite gives assets content-hashed filenames, so they can be cached indefinitely.
	app.use(
		'/assets',
		express.static(path.join(clientDir, 'assets'), {
			immutable: true,
			maxAge: '1y',
		}),
	);
	app.use(express.static(clientDir, { index: false }));

	// Any other path is a client-side route, so serve the app.
	app.get('/{*splat}', (_req, res) => {
		res.setHeader('Cache-Control', 'no-cache');
		res.sendFile('index.html', { root: clientDir });
	});

	// Express's default error page includes the stack trace unless NODE_ENV is production,
	// which Lambda doesn't set. Express recognises error handlers by their four parameters.
	app.use(
		// eslint-disable-next-line @typescript-eslint/no-unused-vars -- Express needs all four parameters.
		(error: unknown, _req: Request, res: Response, _next: NextFunction) => {
			console.error(error);
			res.status(500).send('Internal server error');
		},
	);

	return app;
}
