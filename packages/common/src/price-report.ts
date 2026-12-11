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
