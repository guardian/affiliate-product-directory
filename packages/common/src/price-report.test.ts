import type { PriceReport, QueryRecord } from './price-report';
import {
	affectedArticles,
	availabilityChange,
	countChanges,
	countProducts,
	filterRecords,
	priceChange,
	priceChangeFraction,
	recordChanges,
	reportKeyDate,
} from './price-report';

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
// The kettle's price changing again, later in the same report.
const kettleAgain: QueryRecord = {
	...kettle,
	previous_price: '15.00',
	current_price: '12.00',
};

const report = (
	records: QueryRecord[],
	articlesByProduct?: Record<string, string[]>,
): PriceReport => ({ date: new Date(0), records, articlesByProduct });

describe('countProducts', () => {
	it('counts a product that changed more than once as one', () => {
		expect(countProducts([kettle, kettleAgain, toaster])).toBe(2);
	});
});

describe('affectedArticles', () => {
	it('groups the records by the articles their products are in, with the most changed products first', () => {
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

	it('orders by changed products rather than records, keeping every record', () => {
		expect(
			affectedArticles(
				report([kettle, kettleAgain, kettle, toaster, blender], {
					[kettle.productMerchantUrl]: ['thefilter/kettles'],
					[toaster.productMerchantUrl]: ['thefilter/kitchen'],
					[blender.productMerchantUrl]: ['thefilter/kitchen'],
				}),
			),
		).toEqual([
			{ articleUrl: 'thefilter/kitchen', records: [toaster, blender] },
			{
				articleUrl: 'thefilter/kettles',
				records: [kettle, kettleAgain, kettle],
			},
		]);
	});

	it('orders articles with as many changed products by their ID', () => {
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

const change = (overrides: Partial<QueryRecord>): QueryRecord => ({
	productMerchantUrl: 'https://shop.example/kettle',
	previous_price: '20.00',
	current_price: '20.00',
	previous_availability: 'in-stock',
	current_availability: 'in-stock',
	syncDate: '2026-12-09',
	...overrides,
});

const priceUp = change({ current_price: '25.00' });
const priceDown = change({ current_price: '15.00' });
const nowInStock = change({ previous_availability: 'out-of-stock' });
const nowOutOfStock = change({ current_availability: 'out-of-stock' });
// Dearer and gone out of stock in the same sync.
const priceUpAndOut = change({
	current_price: '22.00',
	current_availability: 'out-of-stock',
});

describe('priceChange', () => {
	it('tells a rise from a fall', () => {
		expect(priceChange(priceUp)).toBe('price-increase');
		expect(priceChange(priceDown)).toBe('price-decrease');
	});

	it('compares prices as numbers, not strings', () => {
		expect(
			priceChange(change({ previous_price: '9.99', current_price: '10.00' })),
		).toBe('price-increase');
		expect(
			priceChange(change({ previous_price: '20', current_price: '20.00' })),
		).toBeUndefined();
	});

	it('has no change without both prices, as for a first price', () => {
		expect(priceChange(change({ previous_price: null }))).toBeUndefined();
		expect(priceChange(change({ current_price: null }))).toBeUndefined();
	});
});

describe('priceChangeFraction', () => {
	it('is the change as a fraction of the previous price', () => {
		expect(priceChangeFraction(priceUp)).toBe(0.25);
		expect(priceChangeFraction(priceDown)).toBe(-0.25);
	});

	it('is undefined without a change it can measure', () => {
		expect(priceChangeFraction(nowInStock)).toBeUndefined();
		expect(
			priceChangeFraction(change({ previous_price: '0', current_price: '5' })),
		).toBeUndefined();
		expect(
			priceChangeFraction(change({ previous_price: null })),
		).toBeUndefined();
	});
});

describe('availabilityChange', () => {
	it('tells coming into stock from going out of it', () => {
		expect(availabilityChange(nowInStock)).toBe('now-in-stock');
		expect(
			availabilityChange(change({ previous_availability: 'pre-order' })),
		).toBe('now-in-stock');
		expect(availabilityChange(nowOutOfStock)).toBe('now-out-of-stock');
	});

	it('has no change for pre-order, the same availability, or a first availability', () => {
		expect(
			availabilityChange(change({ current_availability: 'pre-order' })),
		).toBeUndefined();
		expect(availabilityChange(priceUp)).toBeUndefined();
		expect(
			availabilityChange(change({ previous_availability: null })),
		).toBeUndefined();
	});
});

describe('recordChanges', () => {
	it('has a change for the price and one for the availability', () => {
		expect(recordChanges(priceUpAndOut)).toEqual([
			'price-increase',
			'now-out-of-stock',
		]);
		expect(recordChanges(change({}))).toEqual([]);
	});
});

describe('filterRecords', () => {
	const records = [
		priceUp,
		priceDown,
		nowInStock,
		nowOutOfStock,
		priceUpAndOut,
	];

	it('keeps every record without a filter', () => {
		expect(filterRecords(records, [])).toBe(records);
	});

	it('keeps the records showing any of the changes', () => {
		expect(filterRecords(records, ['price-increase'])).toEqual([
			priceUp,
			priceUpAndOut,
		]);
		expect(filterRecords(records, ['price-decrease', 'now-in-stock'])).toEqual([
			priceDown,
			nowInStock,
		]);
		expect(filterRecords(records, ['now-out-of-stock'])).toEqual([
			nowOutOfStock,
			priceUpAndOut,
		]);
	});
});

describe('countChanges', () => {
	it('counts the records showing each change', () => {
		expect(
			countChanges([
				priceUp,
				priceDown,
				nowInStock,
				nowOutOfStock,
				priceUpAndOut,
			]),
		).toEqual({
			'price-increase': 2,
			'price-decrease': 1,
			'now-in-stock': 1,
			'now-out-of-stock': 2,
		});
	});
});
