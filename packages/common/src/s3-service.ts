import {
	GetObjectCommand,
	ListObjectsV2Command,
	NoSuchKey,
	PutObjectCommand,
	S3Client,
} from '@aws-sdk/client-s3';

/** An object in a bucket, as a listing gives it. */
export type S3ObjectSummary = {
	key: string;
	size?: number;
	modified?: Date;
};

/** Reads, writes and lists text files in S3, for the lambdas and the tool. */
export class S3Service {
	constructor(
		private readonly client = new S3Client({ region: 'eu-west-1' }),
	) {}

	/** Writes the content to the key, replacing any file there. */
	async putObject({
		bucket,
		key,
		content,
		contentType,
	}: {
		bucket: string;
		key: string;
		content: string;
		contentType?: string;
	}): Promise<void> {
		await this.client.send(
			new PutObjectCommand({
				Bucket: bucket,
				Key: key,
				Body: content,
				ContentType: contentType,
			}),
		);
	}

	/**
	 * The file's contents, or undefined if there's no file at the key. S3 only says a key
	 * is missing to a reader that can list the bucket; otherwise this throws Access Denied.
	 */
	async getObjectText(
		bucket: string,
		key: string,
	): Promise<string | undefined> {
		try {
			const response = await this.client.send(
				new GetObjectCommand({ Bucket: bucket, Key: key }),
			);
			return (await response.Body?.transformToString()) ?? '';
		} catch (error) {
			if (error instanceof NoSuchKey) {
				return undefined;
			}
			throw error;
		}
	}

	/** Every file whose key starts with the prefix, reading each page of the listing. */
	async listObjects(
		bucket: string,
		prefix: string,
	): Promise<S3ObjectSummary[]> {
		const objects: S3ObjectSummary[] = [];
		let continuationToken: string | undefined;
		do {
			const response = await this.client.send(
				new ListObjectsV2Command({
					Bucket: bucket,
					Prefix: prefix,
					ContinuationToken: continuationToken,
				}),
			);
			for (const object of response.Contents ?? []) {
				objects.push({
					key: object.Key ?? '',
					size: object.Size,
					modified: object.LastModified,
				});
			}
			continuationToken = response.IsTruncated
				? response.NextContinuationToken
				: undefined;
		} while (continuationToken);
		return objects;
	}
}
