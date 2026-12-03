import type { Config } from '@common/config';
import { getConfig } from '@common/config';
import { appName } from '@common/constants';
import { getParametersFromParameterStore } from '@common/parameterStore';
import type { Handler } from 'aws-lambda';
import { buildAuthClient, runQuery } from './bigquery';
import { query, QueryRecordSchema } from './query';
import { S3FileWriter } from './S3FileWriter';

async function getGcpConfig({ stage, stack }: Config): Promise<string> {
	const name = `/${stage}/${stack}/${appName}/gcp-credentials-config`;
	return getParametersFromParameterStore([name], true).then(
		(parameters) => parameters[name]!,
	);
}

export async function main(): Promise<void> {
	const config = getConfig();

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
	// TODO: how do we stop retaining these after a certain time?
	await new S3FileWriter().writeRecordsToS3File(records);
}

export const eventHandler: Handler = async () => {
	await main();
};
