import type { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { S3Service } from '@common/s3-service';
import { jest } from '@jest/globals';
import type * as S3FileWriterModule from './S3FileWriter';
import '@mocks/ConfigMock';

let S3FileWriter: typeof S3FileWriterModule.S3FileWriter;

beforeAll(async () => {
	// After the config mock, which the writer reads when it's imported.
	({ S3FileWriter } = await import('./S3FileWriter'));
});

describe('writeOutOfStockToS3File', () => {
	const send = jest.fn<(command: PutObjectCommand) => Promise<unknown>>();

	beforeEach(() => {
		send.mockReset();
		send.mockResolvedValue({});
		jest.spyOn(console, 'log').mockImplementation(() => {});
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	it("writes the products as JSON outside the stage's reports", async () => {
		const file = {
			products: [
				{
					productMerchantUrl: 'https://argos.co.uk/product/2',
					region: 'GB' as const,
					price: 24.5,
					currency: 'GBP',
					updatedAt: 1760000000000,
				},
			],
			readAt: 1765000000000,
		};

		await new S3FileWriter(
			new S3Service({ send } as unknown as S3Client),
		).writeOutOfStockToS3File(file);

		expect(send).toHaveBeenCalledTimes(1);
		const input = send.mock.calls[0]?.[0].input;
		expect(input).toMatchObject({
			Key: 'out-of-stock/TEST.json',
			ContentType: 'application/json',
		});
		expect(JSON.parse(input?.Body as string)).toEqual(file);
	});
});
