import type { GuStackProps } from '@guardian/cdk/lib/constructs/core';
import { GuStack } from '@guardian/cdk/lib/constructs/core';
import { type App, Duration } from 'aws-cdk-lib';
import { StartingPosition } from 'aws-cdk-lib/aws-lambda';
import { DynamoEventSource } from 'aws-cdk-lib/aws-lambda-event-sources';
import { Subscription, SubscriptionProtocol, Topic } from 'aws-cdk-lib/aws-sns';
import { Queue } from 'aws-cdk-lib/aws-sqs';
import { appName } from '../../common/src/constants';
import { createAlarms } from './alarms';
import { connectDirectoryUpdateLambdaToCrier, createCrier } from './crier';
import { createDynamoTables } from './dynamo';
import { attachPoliciesToLambda, createLambdas } from './lambda';
import { createPolicies } from './policies';
import { createTool } from './tool';

interface AffiliateProductDirectoryProps extends GuStackProps {
	toolDomainName: string;
	crierRelayRoleName: string;
}

export class AffiliateProductDirectory extends GuStack {
	constructor(scope: App, id: string, props: AffiliateProductDirectoryProps) {
		super(scope, id, props);
		const { stage } = this;

		const alarmActionsEnabled = stage === 'PROD';
		const snsTopic = new Topic(this, 'ProductDirectorySnsTopic');

		new Subscription(this, 'ProductDirectoryErrors', {
			topic: snsTopic,
			endpoint: 'thefilter.dev@guardian.co.uk',
			protocol: SubscriptionProtocol.EMAIL,
		});

		const bucketName = 'aws-frontend-store';
		// The price reports, shared by CODE and PROD, each writing under its stage's folder. No
		// stack manages the bucket, so its rule deleting files after 15 days is set on the
		// bucket itself, not here.
		const reportBucketName = 'affiliate-price-report-bucket';

		const {
			priceUpdateLambda,
			pricesCsvLambda,
			directoryUpdateLambda,
			priceReportLambda,
		} = createLambdas(this, {
			appName,
			stage,
			snsTopic,
			alarmActionsEnabled,
			bucketName,
			reportBucketName,
		});

		const { productPricingTable, productArticleTable } = createDynamoTables(
			this,
			{ stage, appName },
		);

		const {
			productPricingDynamoDBReadPolicy,
			productPricingDynamoDBWritePolicy,
			productArticleDynamoDBReadPolicy,
			productArticleDynamoDBWritePolicy,
			parameterStoreReadPolicy,
			metricPutPolicy,
			s3PutPolicy,
			reportS3PutPolicy,
			reportS3GetPolicy,
		} = createPolicies(this, {
			stage,
			appName,
			productArticleTable,
			productPricingTable,
			region: this.region,
			account: this.account,
			bucketName,
			reportBucketName,
		});

		// Attach policies
		attachPoliciesToLambda(priceUpdateLambda, [
			productPricingDynamoDBReadPolicy,
			productPricingDynamoDBWritePolicy,
			parameterStoreReadPolicy,
			metricPutPolicy,
		]);

		attachPoliciesToLambda(pricesCsvLambda, [
			productPricingDynamoDBReadPolicy,
			s3PutPolicy,
		]);

		// Collects up to a minute's changes to the pricing table, then rewrites the CSV. Each
		// stream shard is batched separately, so a burst of writes arrives as several batches;
		// csv-publisher.ts skips those an earlier rewrite already covered, which relies on the
		// minute's wait. Adding the event source also lets the lambda read the table's stream.
		pricesCsvLambda.addEventSource(
			new DynamoEventSource(productPricingTable, {
				// A new or updated mapping can take minutes to start polling, and LATEST would
				// skip changes made meanwhile. Replaying the stream's last 24 hours instead is
				// harmless, as the CSV is rebuilt from the table, not from the records.
				startingPosition: StartingPosition.TRIM_HORIZON,
				batchSize: 10_000,
				maxBatchingWindow: Duration.minutes(1),
				// A dropped batch is only missed until the next change, which rewrites the
				// whole CSV again.
				retryAttempts: 2,
			}),
		);

		attachPoliciesToLambda(directoryUpdateLambda, [
			productPricingDynamoDBReadPolicy,
			productPricingDynamoDBWritePolicy,
			productArticleDynamoDBReadPolicy,
			productArticleDynamoDBWritePolicy,
			parameterStoreReadPolicy,
			metricPutPolicy,
		]);

		// The out of stock products are read from the pricing table, and written to the
		// report bucket with the day's report.
		attachPoliciesToLambda(priceReportLambda, [
			productPricingDynamoDBReadPolicy,
			parameterStoreReadPolicy,
			metricPutPolicy,
			reportS3PutPolicy,
		]);

		const updatedPriceQueue = new Queue(this, 'ProductPricingUpdateQueue', {
			queueName: `${appName}-pricing-update-${this.stage}`,
			// TODO: determine what other params we need
			//visibilityTimeout: Duration.minutes(10),
			// deadLetterQueue: {
			// 	queue: backfillDLQ,
			// 	maxReceiveCount: 3,
			// },
		});
		updatedPriceQueue.grantSendMessages(priceUpdateLambda);

		const { crierEventBus, crierDlq } = createCrier(this, {
			appName,
			stage,
			crierRelayRoleName: props.crierRelayRoleName,
		});

		connectDirectoryUpdateLambdaToCrier(this, {
			stage,
			lambda: directoryUpdateLambda,
			eventBus: crierEventBus,
			deadLetterQueue: crierDlq,
		});

		createAlarms(this, { appName, alarmActionsEnabled, snsTopic, stage });

		createTool(this, {
			domainName: props.toolDomainName,
			reportBucketName,
			// The products' prices, read from the pricing table on every request, and written
			// to it. The CAPI key is read from Parameter Store. Previews also fetch live prices
			// from the price providers, which read their switches and credentials from there too
			// and record metrics. The price reports list the articles their products are in, from
			// the product-article table.
			policies: [
				productPricingDynamoDBReadPolicy,
				productPricingDynamoDBWritePolicy,
				productArticleDynamoDBReadPolicy,
				parameterStoreReadPolicy,
				metricPutPolicy,
				reportS3GetPolicy,
			],
		});
	}
}
