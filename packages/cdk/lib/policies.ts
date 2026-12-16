import type { GuStack } from '@guardian/cdk/lib/constructs/core';
import type { GuDynamoTable } from '@guardian/cdk/lib/constructs/dynamodb';
import {
	GuAllowPolicy,
	GuDynamoDBReadPolicy,
	GuDynamoDBWritePolicy,
	GuGetS3ObjectsPolicy,
	GuPutS3ObjectsPolicy,
} from '@guardian/cdk/lib/constructs/iam';

export function createPolicies(
	scope: GuStack,
	{
		stage,
		appName,
		productPricingTable,
		productArticleTable,
		bucketName,
		reportBucketName,
		region,
		account,
	}: {
		stage: string;
		appName: string;
		productPricingTable: GuDynamoTable;
		productArticleTable: GuDynamoTable;
		bucketName: string;
		reportBucketName: string;
		region: string;
		account: string;
	},
) {
	const productPricingDynamoDBReadPolicy = new GuDynamoDBReadPolicy(
		scope,
		'ProductPricingDynamoReadPolicy',
		{ tableName: productPricingTable.tableName },
	);

	const productPricingDynamoDBWritePolicy = new GuDynamoDBWritePolicy(
		scope,
		'ProductPricingDynamoWritePolicy',
		{ tableName: productPricingTable.tableName },
	);

	const productArticleDynamoDBReadPolicy = new GuDynamoDBReadPolicy(
		scope,
		'ProductArticleDynamoReadPolicy',
		{ tableName: productArticleTable.tableName },
	);

	const productArticleDynamoDBWritePolicy = new GuDynamoDBWritePolicy(
		scope,
		'ProductArticleDynamoWritePolicy',
		{ tableName: productArticleTable.tableName },
	);

	const parameterStoreReadPolicy = new GuAllowPolicy(
		scope,
		'ProductDirectoryParameterStoreReadPolicy',
		{
			actions: [
				'ssm:GetParameter',
				'ssm:GetParameters',
				'ssm:GetParametersByPath',
			],
			resources: [
				`arn:aws:ssm:${region}:${account}:parameter/${stage}/frontend/${appName}/*`,
			],
		},
	);

	const s3PutPolicy = new GuPutS3ObjectsPolicy(
		scope,
		'PutS3FrontendStoreBucketObjectsPolicy',
		{
			bucketName,
		},
	);

	const reportS3PutPolicy = new GuPutS3ObjectsPolicy(
		scope,
		'PutS3ReportBucketObjectsPolicy',
		{
			bucketName: reportBucketName,
		},
	);

	// Just the stage's out of stock products, which the prices CSV lambda writes alongside
	// the CSV. The key is outOfStockFileKey's, in common/src/out-of-stock.ts.
	const outOfStockS3PutPolicy = new GuPutS3ObjectsPolicy(
		scope,
		'PutS3OutOfStockObjectPolicy',
		{
			bucketName: reportBucketName,
			paths: [`out-of-stock/${stage}.json`],
		},
	);

	const reportS3GetPolicy = new GuGetS3ObjectsPolicy(
		scope,
		'GetS3ReportBucketObjectsPolicy',
		{
			bucketName: reportBucketName,
		},
	);

	const metricPutPolicy = new GuAllowPolicy(scope, 'putMetric', {
		resources: ['*'],
		actions: ['cloudwatch:PutMetricData'],
	});

	return {
		productPricingDynamoDBReadPolicy,
		productPricingDynamoDBWritePolicy,
		productArticleDynamoDBReadPolicy,
		productArticleDynamoDBWritePolicy,
		parameterStoreReadPolicy,
		s3PutPolicy,
		reportS3PutPolicy,
		outOfStockS3PutPolicy,
		reportS3GetPolicy,
		metricPutPolicy,
	};
}
