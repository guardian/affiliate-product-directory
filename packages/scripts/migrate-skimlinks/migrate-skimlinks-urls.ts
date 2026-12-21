/*
Rewrites Skimlinks URLs stored as productMerchantUrl to their retail URLs in the
pricing and article tables. Prices are not changed.

Usage: npx tsx packages/scripts/migrate-skimlinks/migrate-skimlinks-urls.ts <STAGE> [--dry-run]
 */

import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
	DeleteCommand,
	DynamoDBDocumentClient,
	GetCommand,
	PutCommand,
	ScanCommand,
} from '@aws-sdk/lib-dynamodb';
import { getRetailerUrl } from '@common/retailer-url';
import { dynamoConfig } from '@directory-update/aws-config';

type Item = Record<string, unknown> & { productMerchantUrl: string };

interface TableConfig {
	name: string;
	keyAttributes: string[];
}

interface Report {
	scanned: number;
	alreadyRetailer: number;
	unwrappable: string[];
	collisions: string[];
	migrated: string[];
}

const [stage, ...flags] = process.argv.slice(2);
const dryRun = flags.includes('--dry-run');

if (!stage) {
	throw new Error(
		'Usage: npx tsx packages/scripts/migrate-skimlinks/migrate-skimlinks-urls.ts <STAGE> [--dry-run]',
	);
}

const client = DynamoDBDocumentClient.from(new DynamoDBClient(dynamoConfig));

const tables: TableConfig[] = [
	{
		name: `affiliate-product-directory-pricing-${stage}`,
		keyAttributes: ['productMerchantUrl'],
	},
	{
		name: `affiliate-product-directory-product-article-${stage}`,
		keyAttributes: ['productMerchantUrl', 'articleUrl'],
	},
];

async function scanAll(tableName: string): Promise<Item[]> {
	const items: Item[] = [];
	let exclusiveStartKey: Record<string, unknown> | undefined;
	do {
		const page = await client.send(
			new ScanCommand({
				TableName: tableName,
				ExclusiveStartKey: exclusiveStartKey,
			}),
		);
		items.push(...((page.Items ?? []) as Item[]));
		exclusiveStartKey = page.LastEvaluatedKey;
	} while (exclusiveStartKey);
	return items;
}

function keyOf(item: Item, keyAttributes: string[]): Record<string, unknown> {
	return Object.fromEntries(keyAttributes.map((attr) => [attr, item[attr]]));
}

async function migrateTable(
	{ name, keyAttributes }: TableConfig,
	report: Report,
): Promise<void> {
	const items = await scanAll(name);
	report.scanned += items.length;

	for (const item of items) {
		const storedUrl = item.productMerchantUrl;
		const retailerUrl = getRetailerUrl(storedUrl);

		if (retailerUrl === storedUrl) {
			report.alreadyRetailer++;
			continue;
		}
		if (retailerUrl === undefined) {
			report.unwrappable.push(`${name}: ${storedUrl}`);
			continue;
		}

		const migratedItem = { ...item, productMerchantUrl: retailerUrl };
		const existing = await client.send(
			new GetCommand({
				TableName: name,
				Key: keyOf(migratedItem, keyAttributes),
			}),
		);
		if (existing.Item) {
			report.collisions.push(`${name}: ${storedUrl} -> ${retailerUrl}`);
			continue;
		}

		const verb = dryRun ? '[dry run] would migrate' : 'Migrating';
		console.log(`${verb} ${name}: ${storedUrl} -> ${retailerUrl}`);
		if (!dryRun) {
			// Write the new row before deleting the old one, so a failure
			// leaves a duplicate rather than losing the row.
			await client.send(
				new PutCommand({
					TableName: name,
					Item: migratedItem,
					ConditionExpression: 'attribute_not_exists(productMerchantUrl)',
				}),
			);
			await client.send(
				new DeleteCommand({
					TableName: name,
					Key: keyOf(item, keyAttributes),
				}),
			);
		}
		report.migrated.push(`${name}: ${storedUrl} -> ${retailerUrl}`);
	}
}

function printReport(report: Report): void {
	const section = (title: string, lines: string[]) => {
		console.log(`\n${title}: ${lines.length}`);
		lines.forEach((line) => console.log(`  ${line}`));
	};
	console.log(`\nStage ${stage}${dryRun ? ' (dry run, nothing written)' : ''}`);
	console.log(`Rows scanned: ${report.scanned}`);
	console.log(`Already retail URLs: ${report.alreadyRetailer}`);
	section(dryRun ? 'Would migrate' : 'Migrated', report.migrated);
	section('Not migrated: retail row already exists', report.collisions);
	section('Not migrated: could not be unwrapped', report.unwrappable);
}

async function main(): Promise<void> {
	const report: Report = {
		scanned: 0,
		alreadyRetailer: 0,
		unwrappable: [],
		collisions: [],
		migrated: [],
	};
	for (const table of tables) {
		await migrateTable(table, report);
	}
	printReport(report);
}

await main();
