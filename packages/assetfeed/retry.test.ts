import { createCorsair } from 'corsair/core';
import { assetfeed } from './index';

// Through the real path, createCorsair -> binder -> request(), with fetch
// mocked: core retries a 429 and the plugin adds no retry of its own.
const PROVIDER = 'https://api.assetfeed.com/';

// `unknown` because each answer is the provider's own JSON shape.
function answer(status: number, body: unknown) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json', 'retry-after': '0' },
	});
}

function mockProvider(responses: Response[]) {
	const calls: string[] = [];
	jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
		const url = String(input instanceof Request ? input.url : input);
		if (url.startsWith(PROVIDER)) calls.push(url);
		return responses.shift() ?? answer(500, { message: 'no more answers' });
	});
	return calls;
}

beforeEach(() => {
	jest.spyOn(console, 'log').mockImplementation(() => undefined);
	jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
	jest.restoreAllMocks();
});

const args = {
	model: 'assetfeed/assetfeed-rerank-v1',
	query: 'hello',
	documents: ['a', 'b'],
};

describe('assetfeed over the real request path', () => {
	it('sends one POST to the rerank URL and parses the reply', async () => {
		const calls = mockProvider([
			answer(200, { results: [{ index: 1, relevance_score: 0.8 }] }),
		]);
		const corsair = createCorsair({
			plugins: [assetfeed({ key: 'test-key' })],
		});
		await expect(corsair.assetfeed.api.rerank.create(args)).resolves.toEqual({
			results: [{ index: 1, score: 0.8 }],
		});
		expect(calls).toEqual(['https://api.assetfeed.com/api/v1/models/rerank']);
	});

	it('retries a 429 once the API recovers', async () => {
		const calls = mockProvider([
			answer(429, { message: 'Too many requests' }),
			answer(200, { results: [{ index: 0, relevance_score: 0.5 }] }),
		]);
		const corsair = createCorsair({
			plugins: [assetfeed({ key: 'test-key' })],
		});
		await expect(
			corsair.assetfeed.api.rerank.create(args),
		).resolves.toBeDefined();
		expect(calls).toHaveLength(2);
	});
});
