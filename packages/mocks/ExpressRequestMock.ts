import { createServer, request as httpRequest } from 'node:http';
import type { RequestOptions } from 'node:http';
import type { Application } from 'express';

type Headers = Record<string, string>;

interface Response {
	status: number;
	headers: Headers;
	body: unknown;
	text: string;
}

class ExpressRequestMock implements PromiseLike<Response> {
	private method = 'GET';
	private path = '/';
	private readonly headers: Headers = {};
	private body?: string;
	private response?: Promise<Response>;

	constructor(private readonly app: Application) {}

	get(path: string) {
		this.method = 'GET';
		this.path = path;
		return this;
	}

	post(path: string) {
		this.method = 'POST';
		this.path = path;
		return this;
	}

	delete(path: string) {
		this.method = 'DELETE';
		this.path = path;
		return this;
	}

	set(name: string, value: string) {
		this.headers[name] = value;
		return this;
	}

	query(query: Record<string, string | number | boolean | undefined>) {
		const url = new URL(this.path, 'http://localhost');
		for (const [name, value] of Object.entries(query)) {
			if (value !== undefined) {
				url.searchParams.set(name, String(value));
			}
		}
		this.path = `${url.pathname}${url.search}`;
		return this;
	}

	send(body: unknown) {
		this.body = JSON.stringify(body);
		this.headers['Content-Type'] ??= 'application/json';
		return this;
	}

	then<TResult1 = Response, TResult2 = never>(
		onfulfilled?:
			((value: Response) => TResult1 | PromiseLike<TResult1>) | null,
		onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
	): PromiseLike<TResult1 | TResult2> {
		return this.execute().then(onfulfilled, onrejected);
	}

	private execute() {
		this.response ??= this.sendRequest();
		return this.response;
	}

	private async sendRequest(): Promise<Response> {
		const server = createServer(this.app);
		await new Promise<void>((resolve, reject) => {
			server.once('error', reject);
			server.listen(0, '127.0.0.1', resolve);
		});

		try {
			const address = server.address();
			if (!address || typeof address === 'string') {
				throw new Error('Could not get the test server address');
			}
			const options: RequestOptions = {
				hostname: '127.0.0.1',
				port: address.port,
				path: this.path,
				method: this.method,
				headers: this.headers,
			};
			return await new Promise<Response>((resolve, reject) => {
				const request = httpRequest(options, (response) => {
					let text = '';
					response.setEncoding('utf8');
					response.on('data', (chunk: string) => {
						text += chunk;
					});
					response.on('end', () => {
						const headers = Object.fromEntries(
							Object.entries(response.headers).flatMap(([name, value]) =>
								value === undefined
									? []
									: [[name, Array.isArray(value) ? value.join(', ') : value]],
							),
						);
						let body: unknown = text;
						if (headers['content-type']?.includes('application/json')) {
							try {
								body = JSON.parse(text);
							} catch {
								body = text;
							}
						}
						resolve({
							status: response.statusCode ?? 200,
							headers,
							body,
							text,
						});
					});
				});
				request.on('error', reject);
				request.end(this.body);
			});
		} finally {
			await new Promise<void>((resolve, reject) => {
				server.close((error) => (error ? reject(error) : resolve()));
			});
		}
	}
}

export const request = (app: Application) => new ExpressRequestMock(app);
