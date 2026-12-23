import z from 'zod';

// BigQuery returns BIGNUMERIC as decimal objects; keep their precision as strings.
const bigNumericSchema = z.coerce
	.string()
	.regex(/^-?\d+(\.\d+)?(e[+-]?\d+)?$/i)
	.nullable();

export const QueryRecordSchema = z.object({
	productMerchantUrl: z.string(),
	previous_price: bigNumericSchema,
	current_price: bigNumericSchema,
	previous_availability: z.string().nullable(),
	current_availability: z.string().nullable(),
	syncDate: z.preprocess(
		(value) =>
			typeof value === 'object' && value !== null && 'value' in value
				? value.value
				: value,
		z.string(),
	),
});

export type QueryRecord = z.infer<typeof QueryRecordSchema>;
export type PriceReport = {
	date: Date;
	records: QueryRecord[];
	/**
	 * The articles each record's product is in, as CAPI IDs, by productMerchantUrl. Left out
	 * if the product-article table couldn't be read.
	 */
	articlesByProduct?: Record<string, string[]>;
	/** The Composer URL of each of those articles that has one, by its CAPI ID. */
	composerUrls?: Record<string, string>;
};

/**
 * The date of a report from its key, such as STAGE/price-report-09-12-2026.json, as
 * YYYY-MM-DD, so dates sort as strings. Undefined for a key without one.
 */
export const reportKeyDate = (key: string): string | undefined => {
	const match = /price-report-(\d{2})-(\d{2})-(\d{4})\.json$/.exec(key);
	if (!match) {
		return undefined;
	}
	const [, day, month, year] = match;
	return `${year}-${month}-${day}`;
};

/** An article with products in a report, and their records. */
export type AffectedArticle = {
	/** The article's CAPI ID, such as thefilter/2026/dec/01/best-air-fryers. */
	articleUrl: string;
	records: QueryRecord[];
};

/**
 * How many different products the records are for. A product can change more than once in
 * a report, with a record for each change.
 */
export const countProducts = (records: QueryRecord[]): number =>
	new Set(records.map((record) => record.productMerchantUrl)).size;

/**
 * The articles with products in the report, with all their records, those with the most
 * changed products first.
 */
export const affectedArticles = (report: PriceReport): AffectedArticle[] => {
	const byArticle = new Map<string, QueryRecord[]>();
	for (const record of report.records) {
		for (const articleUrl of report.articlesByProduct?.[
			record.productMerchantUrl
		] ?? []) {
			// Added to the article's own array, rather than copying it for each record.
			const articleRecords = byArticle.get(articleUrl) ?? [];
			articleRecords.push(record);
			byArticle.set(articleUrl, articleRecords);
		}
	}
	return [...byArticle]
		.map(([articleUrl, records]) => ({ articleUrl, records }))
		.sort(
			(a, b) =>
				countProducts(b.records) - countProducts(a.records) ||
				a.articleUrl.localeCompare(b.articleUrl),
		);
};

/** The kinds of change a report's record can show, which the report can be filtered by. */
export const reportChanges = [
	'price-increase',
	'price-decrease',
	'now-in-stock',
	'now-out-of-stock',
] as const;

export type ReportChange = (typeof reportChanges)[number];

/**
 * A record's previous and current prices as numbers, to compare them. Undefined if either
 * is missing, as for a product's first price.
 */
const prices = (
	record: QueryRecord,
): { previous: number; current: number } | undefined =>
	record.previous_price === null || record.current_price === null
		? undefined
		: {
				previous: Number(record.previous_price),
				current: Number(record.current_price),
			};

/**
 * How much a record's price changed, as a fraction of its previous price: 0.25 for 25%
 * higher. Undefined if either price is missing, or the previous price was zero.
 */
export const priceChangeFraction = (
	record: QueryRecord,
): number | undefined => {
	const { previous, current } = prices(record) ?? {};
	if (previous === undefined || current === undefined) {
		return undefined;
	}
	if (previous === 0 || current === previous) {
		return undefined;
	}
	return (current - previous) / previous;
};

/** Whether a record's price went up or down. Undefined if it didn't change, or either is missing. */
export const priceChange = (
	record: QueryRecord,
): 'price-increase' | 'price-decrease' | undefined => {
	const { previous, current } = prices(record) ?? {};
	if (previous === undefined || current === undefined) {
		return undefined;
	}
	if (current > previous) {
		return 'price-increase';
	}
	if (current < previous) {
		return 'price-decrease';
	}
	return undefined;
};

/**
 * Whether a record's product came into stock or went out of it. Undefined for any other
 * change, such as to pre-order, or if its previous availability is missing, as for a
 * product's first price.
 */
export const availabilityChange = (
	record: QueryRecord,
): 'now-in-stock' | 'now-out-of-stock' | undefined => {
	const { previous_availability: previous, current_availability: current } =
		record;
	if (previous === null || previous === current) {
		return undefined;
	}
	if (current === 'in-stock') {
		return 'now-in-stock';
	}
	if (current === 'out-of-stock') {
		return 'now-out-of-stock';
	}
	return undefined;
};

/** The changes a record shows: up to one for its price and one for its availability. */
export const recordChanges = (record: QueryRecord): ReportChange[] =>
	[priceChange(record), availabilityChange(record)].filter(
		(change): change is ReportChange => change !== undefined,
	);

/** The records showing any of the changes, or all the records if none are given. */
export const filterRecords = (
	records: QueryRecord[],
	changes: readonly ReportChange[],
): QueryRecord[] =>
	changes.length === 0
		? records
		: records.filter((record) =>
				recordChanges(record).some((change) => changes.includes(change)),
			);

/** How many of the records show each change. */
export const countChanges = (
	records: QueryRecord[],
): Record<ReportChange, number> => {
	const counts = Object.fromEntries(
		reportChanges.map((change) => [change, 0]),
	) as Record<ReportChange, number>;
	for (const record of records) {
		for (const change of recordChanges(record)) {
			counts[change] += 1;
		}
	}
	return counts;
};
