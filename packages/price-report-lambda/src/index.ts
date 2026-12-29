import type { Config } from '@common/config';
import { getConfig } from '@common/config';
import { appName } from '@common/constants';
import { DynamoService } from '@common/database-service';
import { getParametersFromParameterStore } from '@common/parameterStore';
import { QueryRecordSchema } from '@common/price-report';
import type { Handler } from 'aws-lambda';
import { buildAuthClient, runQuery } from './bigquery';
import { publishOutOfStock } from './out-of-stock';
import { query } from './query';
import { S3FileWriter } from './S3FileWriter';

async function getGcpConfig({ stage, stack }: Config): Promise<string> {
	const name = `/${stage}/${stack}/${appName}/gcp-credentials-config`;
	return getParametersFromParameterStore([name], true).then(
		(parameters) => parameters[name]!,
	);
}

async function publishPriceReport(
	config: Config,
	writer: S3FileWriter,
): Promise<void> {
	const gcpConfig = await getGcpConfig(config);
	const { stage } = config;
	const authClient = await buildAuthClient(gcpConfig);

	// Let's start with just GB for now
	const [rows] = await runQuery(
		authClient,
		`datatech-platform-${stage.toLowerCase()}`,
		query('GB', stage),
	);
	const records = QueryRecordSchema.array().parse(rows);
	console.log(
		`${records.length} price+availability changes in the last 24 hours`,
	);
	// Write the records to a JSON file in S3, to be read by the tool client
	// Each run generates a new file
	await writer.writeRecordsToS3File(records);
}

/**
 * Writes the day's price report and the out of stock products. Neither waits on the other,
 * so one failing doesn't stop the other being written, but the run fails, so the alarm
 * goes off.
 */
export async function main(): Promise<void> {
	const config = getConfig();
	const writer = new S3FileWriter();

	const results = await Promise.allSettled([
		publishPriceReport(config, writer),
		publishOutOfStock(
			() => new DynamoService(config.stage).getAllProducts(),
			(file) => writer.writeOutOfStockToS3File(file),
		),
	]);
	const errors = results.flatMap((result) =>
		result.status === 'rejected' ? [result.reason as unknown] : [],
	);
	if (errors.length > 0) {
		// Lambda's log of the thrown error leaves out the errors inside it.
		errors.forEach((error) => console.error(error));
		throw new AggregateError(
			errors,
			`${errors.length} of the price report lambda's ${results.length} jobs failed`,
		);
	}
}

export const eventHandler: Handler = async () => {
	await main();
};
