import type { S3Client } from '@aws-sdk/client-s3';
import { NoSuchKey } from '@aws-sdk/client-s3';
import { jest } from '@jest/globals';
import { S3Service } from './s3-service';

type Command = { input: Record<string, unknown> };

describe('S3Service', () => {
	const send = jest.fn<(command: Command) => Promise<unknown>>();
	const s3 = new S3Service({ send } as unknown as S3Client);
	const body = (content: string) => ({
		Body: { transformToString: () => Promise.resolve(content) },
	});

	beforeEach(() => {
		send.mockReset();
	});

	describe('putObject', () => {
		it('writes the content to the key', async () => {
			send.mockResolvedValue({});

			await s3.putObject({
				bucket: 'a-bucket',
				key: 'CODE/file.json',
				content: '{}',
				contentType: 'application/json',
			});

			expect(send.mock.calls[0]?.[0].input).toEqual({
				Bucket: 'a-bucket',
				Key: 'CODE/file.json',
				Body: '{}',
				ContentType: 'application/json',
			});
		});

		it("fails when the file can't be written", async () => {
			send.mockRejectedValue(new Error('S3 is unavailable'));

			await expect(
				s3.putObject({ bucket: 'a-bucket', key: 'file', content: '' }),
			).rejects.toThrow('S3 is unavailable');
		});
	});

	describe('getObjectText', () => {
		it("returns the file's contents", async () => {
			send.mockResolvedValue(body('a,b'));

			expect(await s3.getObjectText('a-bucket', 'file.csv')).toBe('a,b');
			expect(send.mock.calls[0]?.[0].input).toEqual({
				Bucket: 'a-bucket',
				Key: 'file.csv',
			});
		});

		it('is empty for a file with no body', async () => {
			send.mockResolvedValue({});

			expect(await s3.getObjectText('a-bucket', 'file.csv')).toBe('');
		});

		it("is undefined when there's no file at the key", async () => {
			send.mockRejectedValue(
				new NoSuchKey({
					message: 'The specified key does not exist.',
					$metadata: {},
				}),
			);

			expect(await s3.getObjectText('a-bucket', 'file.csv')).toBeUndefined();
		});

		it("throws when the file can't be read", async () => {
			send.mockRejectedValue(new Error('Access Denied'));

			await expect(s3.getObjectText('a-bucket', 'file.csv')).rejects.toThrow(
				'Access Denied',
			);
		});
	});

	describe('listObjects', () => {
		it('lists the files under the prefix, reading every page', async () => {
			const modified = new Date('2026-12-16T13:00:00Z');
			send
				.mockResolvedValueOnce({
					Contents: [{ Key: 'CODE/a.json', Size: 10, LastModified: modified }],
					IsTruncated: true,
					NextContinuationToken: 'page-2',
				})
				.mockResolvedValueOnce({ Contents: [{ Key: 'CODE/b.json' }] });

			expect(await s3.listObjects('a-bucket', 'CODE/')).toEqual([
				{ key: 'CODE/a.json', size: 10, modified },
				{ key: 'CODE/b.json', size: undefined, modified: undefined },
			]);
			expect(send.mock.calls.map(([command]) => command.input)).toEqual([
				{ Bucket: 'a-bucket', Prefix: 'CODE/', ContinuationToken: undefined },
				{ Bucket: 'a-bucket', Prefix: 'CODE/', ContinuationToken: 'page-2' },
			]);
		});

		it('is empty when nothing is under the prefix', async () => {
			send.mockResolvedValue({});

			expect(await s3.listObjects('a-bucket', 'CODE/')).toEqual([]);
		});
	});
});
