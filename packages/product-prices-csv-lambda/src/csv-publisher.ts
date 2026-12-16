import { getConfig } from '@common/config';
import { DynamoService } from '@common/database-service';
import type { PricedProduct, Product } from '@common/models';
import { isOutOfStock, toOutOfStockProduct } from '@common/out-of-stock';
import type { DynamoDBRecord } from 'aws-lambda';
import { S3FileWriter } from '@prices-csv/S3FileWriter';

// Stream timestamps are rounded down to the second and come from DynamoDB's clock, not
// this lambda's. Must stay well under the stream's 1-minute batching window, or the extra
// batches after a price run would no longer be skipped.
const CLOCK_MARGIN_MS = 5_000;

/** The products the CSV lists: those still in the directory that have a price. */
const isPublishable = (product: Product): product is PricedProduct =>
	product.removed !== 'true' &&
	product.price !== undefined &&
	product.currency !== undefined;

/**
 * Rewrites the prices CSV, and the out of stock products the tool shows, from one read of
 * the whole pricing table, started at `readAt`.
 */
export async function publishFromPricingTable(
	readAt = Date.now(),
): Promise<void> {
	const { stage } = getConfig();
	const products = await new DynamoService(stage).getAllProducts();
	const publishable = products.filter(isPublishable);
	const outOfStock = products.filter(isOutOfStock).map(toOutOfStockProduct);

	const writer = new S3FileWriter();
	await Promise.all([
		writer.writeProductsToS3File(publishable),
		writer.writeOutOfStockToS3File({ products: outOfStock, readAt }),
	]);
	console.log(
		`Wrote ${publishable.length} product prices to the CSV, and ${outOfStock.length} out of stock products`,
	);
}

/**
 * Handles a batch of pricing table changes. The stream's records only say that something
 * changed, so the CSV and the out of stock products are rebuilt from the table.
 *
 * Lambda batches each stream shard separately, so one burst of writes, like a price run,
 * arrives as several batches, handled one after another. Once one of them has rewritten
 * the files, the rest are skipped if every change in them was made before that rewrite
 * started reading the table.
 *
 * When that read started is kept in memory, so a new lambda instance always rewrites. That
 * costs an extra rewrite but never misses a change. It relies on the lambda running one
 * invocation at a time, so the files in S3 were read no earlier than the time remembered here.
 */
export function createChangeHandler() {
	let lastReadStartedAt: number | undefined;

	return async (records: DynamoDBRecord[]): Promise<void> => {
		// A record without a timestamp counts as a change made now.
		const newestChangeAt = Math.max(
			...records.map(
				(record) =>
					(record.dynamodb?.ApproximateCreationDateTime ?? Infinity) * 1000,
			),
		);
		if (
			lastReadStartedAt !== undefined &&
			newestChangeAt + CLOCK_MARGIN_MS < lastReadStartedAt
		) {
			console.log(
				`The prices CSV and out of stock products already include these ${records.length} pricing table changes, skipping. ` +
					`Newest change: ${new Date(newestChangeAt).toISOString()} (rounded down to the second). ` +
					`Last full read of the table started: ${new Date(lastReadStartedAt).toISOString()}`,
			);
			return;
		}

		console.log(
			`${records.length} pricing table changes, rewriting the prices CSV and out of stock products`,
		);
		const readStartedAt = Date.now();
		await publishFromPricingTable(readStartedAt);
		lastReadStartedAt = readStartedAt;
	};
}
