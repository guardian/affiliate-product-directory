import type { PriceReport, QueryRecord } from './price-report';
import { affectedArticles, reportKeyDate } from './price-report';

describe('reportKeyDate', () => {
	it("reads the date in a report's key", () => {
		expect(reportKeyDate('PROD/price-report-09-12-2026.json')).toBe(
			'2026-12-09',
		);
	});

	it('has no date for another key', () => {
		expect(reportKeyDate('PROD/notes.json')).toBeUndefined();
	});
});

const record = (productMerchantUrl: string): QueryRecord => ({
	productMerchantUrl,
	previous_price: '20.00',
	current_price: '15.00',
	previous_availability: 'in stock',
	current_availability: 'in stock',
	syncDate: '2026-12-09',
});

const kettle = record('https://shop.example/kettle');
const toaster = record('https://shop.example/toaster');
const blender = record('https://shop.example/blender');

const report = (
	records: QueryRecord[],
	articlesByProduct?: Record<string, string[]>,
): PriceReport => ({ date: new Date(0), records, articlesByProduct });

describe('affectedArticles', () => {
	it('groups the records by the articles their products are in, with the most records first', () => {
		expect(
			affectedArticles(
				report([kettle, toaster], {
					[kettle.productMerchantUrl]: [
						'thefilter/kettles',
						'thefilter/kitchen',
					],
					[toaster.productMerchantUrl]: ['thefilter/kitchen'],
				}),
			),
		).toEqual([
			{ articleUrl: 'thefilter/kitchen', records: [kettle, toaster] },
			{ articleUrl: 'thefilter/kettles', records: [kettle] },
		]);
	});

	it('orders articles with as many records by their ID', () => {
		expect(
			affectedArticles(
				report([kettle, toaster], {
					[kettle.productMerchantUrl]: ['thefilter/b'],
					[toaster.productMerchantUrl]: ['thefilter/a'],
				}),
			).map(({ articleUrl }) => articleUrl),
		).toEqual(['thefilter/a', 'thefilter/b']);
	});

	it('leaves out products in no article', () => {
		expect(
			affectedArticles(
				report([kettle, blender], {
					[kettle.productMerchantUrl]: ['thefilter/kettles'],
					[blender.productMerchantUrl]: [],
				}),
			),
		).toEqual([{ articleUrl: 'thefilter/kettles', records: [kettle] }]);
	});

	it("has no articles when the report's articles couldn't be read", () => {
		expect(affectedArticles(report([kettle]))).toEqual([]);
	});
});
