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
};
