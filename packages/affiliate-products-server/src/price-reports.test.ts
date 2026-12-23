import type { S3Client } from '@aws-sdk/client-s3';
import type { DynamoService } from '@common/database-service';
import { S3Service } from '@common/s3-service';
import { jest } from '@jest/globals';
import type { GetArticlesForProduct } from './price-reports';
import {
	articlesForProduct,
	getPriceReport,
	listPriceReports,
} from './price-reports';

const record = (productMerchantUrl: string) => ({
	productMerchantUrl,
	previous_price: '20.00',
	current_price: '15.00',
	previous_availability: 'in stock',
	current_availability: 'in stock',
	syncDate: '2026-12-09',
});

const kettle = 'https://shop.example/kettle';
const toaster = 'https://shop.example/toaster';

// An S3 client whose every report file holds these records.
const s3With = (records: unknown[]) => {
	const send = jest.fn(() =>
		Promise.resolve({
			Body: {
				transformToString: () => Promise.resolve(JSON.stringify(records)),
			},
		}),
	);
	return { client: new S3Service({ send } as unknown as S3Client), send };
};

describe('getPriceReport', () => {
	let time = 0;
	const now = () => time;
	const hour = 60 * 60 * 1000;

	beforeEach(() => {
		time = 0;
		jest.spyOn(console, 'error').mockImplementation(() => undefined);
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	it('reads the articles each product is in, once per product, with their Composer URLs', async () => {
		const { client } = s3With([
			record(kettle),
			record(toaster),
			record(kettle),
		]);
		const getArticlesForProduct = jest.fn<GetArticlesForProduct>((url) =>
			Promise.resolve(
				url === kettle
					? [
							{
								articleUrl: 'thefilter/kettles',
								composerUrl: 'https://composer.example/content/1',
							},
							{ articleUrl: 'thefilter/kitchen' },
						]
					: [],
			),
		);

		const report = await getPriceReport(
			getArticlesForProduct,
			client,
			now,
		)('CODE/price-report-09-12-2026.json');

		expect(report?.records).toHaveLength(3);
		expect(report?.articlesByProduct).toEqual({
			[kettle]: ['thefilter/kettles', 'thefilter/kitchen'],
			[toaster]: [],
		});
		expect(report?.composerUrls).toEqual({
			'thefilter/kettles': 'https://composer.example/content/1',
		});
		expect(getArticlesForProduct).toHaveBeenCalledTimes(2);
	});

	it("sends the report without its articles when they can't be read, and tries them again next time", async () => {
		const { client, send } = s3With([record(kettle)]);
		const getArticlesForProduct = jest
			.fn<GetArticlesForProduct>()
			.mockRejectedValueOnce(new Error('Throttled'))
			.mockResolvedValue([{ articleUrl: 'thefilter/kettles' }]);
		const getReport = getPriceReport(getArticlesForProduct, client, now);

		const first = await getReport('CODE/price-report-09-12-2026.json');
		expect(first?.records).toHaveLength(1);
		expect(first?.articlesByProduct).toBeUndefined();

		const second = await getReport('CODE/price-report-09-12-2026.json');
		expect(second?.articlesByProduct).toEqual({
			[kettle]: ['thefilter/kettles'],
		});
		expect(send).toHaveBeenCalledTimes(2);
	});

	it('keeps a report with its articles for an hour', async () => {
		const { client, send } = s3With([record(kettle)]);
		const getArticlesForProduct = jest.fn<GetArticlesForProduct>(() =>
			Promise.resolve([{ articleUrl: 'thefilter/kettles' }]),
		);
		const getReport = getPriceReport(getArticlesForProduct, client, now);

		await getReport('CODE/price-report-09-12-2026.json');
		time = hour - 1;
		await getReport('CODE/price-report-09-12-2026.json');
		expect(send).toHaveBeenCalledTimes(1);
		expect(getArticlesForProduct).toHaveBeenCalledTimes(1);

		time = hour;
		await getReport('CODE/price-report-09-12-2026.json');
		expect(send).toHaveBeenCalledTimes(2);
		expect(getArticlesForProduct).toHaveBeenCalledTimes(2);
	});
});

describe('listPriceReports', () => {
	it('lists the newest report first', async () => {
		const send = jest.fn(() =>
			Promise.resolve({
				Contents: [
					{ Key: 'CODE/price-report-01-12-2026.json' },
					{ Key: 'CODE/price-report-09-12-2026.json' },
					{ Key: 'CODE/price-report-10-11-2026.json' },
				],
			}),
		);
		const listReports = listPriceReports(
			new S3Service({ send } as unknown as S3Client),
		);

		const reports = await listReports('CODE');

		expect(Array.from(reports ?? [], ({ key }) => key)).toEqual([
			'CODE/price-report-09-12-2026.json',
			'CODE/price-report-01-12-2026.json',
			'CODE/price-report-10-11-2026.json',
		]);
	});
});

describe('articlesForProduct', () => {
	it("links each article to the stage's Composer, if the table has its Composer ID", async () => {
		const getArticleProductsForProduct = jest.fn(() =>
			Promise.resolve([
				{
					productMerchantUrl: kettle,
					articleUrl: 'thefilter/kettles',
					composerArticleId: 'abc123',
				},
				{
					productMerchantUrl: kettle,
					articleUrl: 'thefilter/kitchen',
					composerArticleId: '',
				},
			]),
		);
		const dynamoService = {
			getArticleProductsForProduct,
		} as unknown as DynamoService;

		await expect(
			articlesForProduct(dynamoService, 'PROD')(kettle),
		).resolves.toEqual([
			{
				articleUrl: 'thefilter/kettles',
				composerUrl: 'https://composer.gutools.co.uk/content/abc123',
			},
			{ articleUrl: 'thefilter/kitchen', composerUrl: undefined },
		]);
		expect(getArticleProductsForProduct).toHaveBeenCalledWith(kettle);
	});
});
