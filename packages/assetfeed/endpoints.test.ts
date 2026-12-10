import { ApiError, request } from 'corsair/http';
import { assetfeedEndpointsNested } from './endpoints';

jest.mock('corsair/http', () => ({
	...jest.requireActual('corsair/http'),
	request: jest.fn(),
}));

const mockRequest = jest.mocked(request);
// Endpoints read only `ctx.key`; a full AssetFeedContext needs a database and
// the binder, so the tests pass just the key and cast it at the call.
const ctx = { key: 'test-key' };

// `unknown` because an error body is whatever JSON the provider sent.
function apiError(status: number, body: unknown): ApiError {
	return new ApiError(
		{ method: 'POST', url: 'https://api.assetfeed.com/api/v1/models/rerank' },
		{
			url: 'https://api.assetfeed.com/api/v1/models/rerank',
			ok: false,
			status,
			statusText: 'Error',
			body,
		},
		'failed',
		{ retryAfter: 7 },
	);
}

const args = {
	model: 'assetfeed/assetfeed-rerank-v1',
	query: 'hello',
	documents: ['a', 'b'],
};

describe('assetfeed endpoints', () => {
	beforeEach(() => mockRequest.mockReset());

	it('reranks and sends the documented request', async () => {
		mockRequest.mockResolvedValue({
			results: [
				{ index: 1, relevance_score: 0.9 },
				{ index: 0, relevance_score: 0.1 },
			],
		});
		const result = await assetfeedEndpointsNested.rerank.create(ctx as never, {
			...args,
			top_n: 2,
		});
		expect(result).toEqual({
			results: [
				{ index: 1, score: 0.9 },
				{ index: 0, score: 0.1 },
			],
		});
		expect(mockRequest.mock.calls[0]?.[0]?.BASE).toBe(
			'https://api.assetfeed.com',
		);
		expect(mockRequest.mock.calls[0]?.[0]?.HEADERS).toEqual({
			Accept: 'application/json',
			Authorization: 'Bearer test-key',
		});
		expect(mockRequest.mock.calls[0]?.[1]).toMatchObject({
			method: 'POST',
			url: '/api/v1/models/rerank',
			body: { ...args, top_n: 2 },
		});
	});

	it('leaves top_n out when it is not set', async () => {
		mockRequest.mockResolvedValue({ results: [] });
		await assetfeedEndpointsNested.rerank.create(ctx as never, args);
		expect(mockRequest.mock.calls[0]?.[1]?.body).toEqual(args);
	});

	it('keeps a valid empty ranking', async () => {
		mockRequest.mockResolvedValue({ results: [] });
		await expect(
			assetfeedEndpointsNested.rerank.create(ctx as never, args),
		).resolves.toEqual({ results: [] });
	});

	it('rejects more than 100 documents before calling the API', async () => {
		await expect(
			assetfeedEndpointsNested.rerank.create(ctx as never, {
				...args,
				documents: Array.from({ length: 101 }, () => 'x'),
			}),
		).rejects.toThrow();
		expect(mockRequest).not.toHaveBeenCalled();
	});

	it.each([
		['an empty body', {}],
		['no body', undefined],
		['a row without a score', { results: [{ index: 0 }] }],
	])('rejects a rerank reply with %s', async (_label, reply) => {
		mockRequest.mockResolvedValue(reply);
		await expect(
			assetfeedEndpointsNested.rerank.create(ctx as never, args),
		).rejects.toThrow(/unexpected rerank response/);
	});

	it('keeps the API message on a failed call, as an ApiError with its status', async () => {
		mockRequest.mockRejectedValue(
			apiError(402, { message: 'No credits left' }),
		);
		const error = await assetfeedEndpointsNested.rerank
			.create(ctx as never, args)
			.catch((e: unknown) => e);
		expect(error).toBeInstanceOf(ApiError);
		expect(error).toMatchObject({
			status: 402,
			retryAfter: 7,
			body: { message: 'No credits left' },
		});
		expect((error as Error).message).toBe(
			'AssetFeed HTTP 402: No credits left',
		);
	});

	it('scrubs the key from an echoed error message', async () => {
		mockRequest.mockRejectedValue(
			apiError(401, { message: 'invalid api token test-key' }),
		);
		const error = await assetfeedEndpointsNested.rerank
			.create(ctx as never, args)
			.catch((e: unknown) => e);
		expect(JSON.stringify(error)).not.toContain('test-key');
		expect((error as Error).message).not.toContain('test-key');
	});

	it('scrubs an email address the provider repeats back', async () => {
		mockRequest.mockRejectedValue(
			apiError(400, { message: "Model 'jo.doe@example.com' is not supported" }),
		);
		const error = await assetfeedEndpointsNested.rerank
			.create(ctx as never, args)
			.catch((e: unknown) => e);
		expect((error as Error).message).toContain(
			"Model '[email]' is not supported",
		);
		expect(JSON.stringify(error)).not.toContain('example.com');
	});

	it('refuses a key with a control character without quoting it', async () => {
		const error = await assetfeedEndpointsNested.rerank
			.create({ key: 'abc\ndef' } as never, args)
			.catch((e: unknown) => e);
		expect((error as Error).message).toMatch(/control character/);
		expect((error as Error).message).not.toContain('abc');
		expect(mockRequest).not.toHaveBeenCalled();
	});
});
