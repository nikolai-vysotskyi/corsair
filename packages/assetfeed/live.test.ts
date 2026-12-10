import { assetfeedEndpointsNested as endpoints } from './endpoints';

const key = process.env.ASSETFEED_API_KEY;
if (!key) console.warn('ASSETFEED_API_KEY is unset. Live calls are skipped.');

(key ? describe : describe.skip)('assetfeed live', () => {
	// Endpoints read only `ctx.key`, so the live call passes just the key.
	it('ranks the relevant document first', async () => {
		const result = await endpoints.rerank.create({ key } as never, {
			model: 'assetfeed/assetfeed-rerank-v1',
			query: 'Where is the Eiffel Tower?',
			documents: ['Bananas are yellow.', 'The Eiffel Tower is in Paris.'],
		});
		expect(result.results[0]?.index).toBe(1);
	});
});
