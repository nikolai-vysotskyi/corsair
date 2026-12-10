import { assetfeed } from './index';

// The real keyBuilder takes a full AssetFeedKeyBuilderContext (database, key
// manager). These tests pass only the fields it reads, so the builder is typed
// loosely; `unknown` because each test builds its own partial context.
type Builder = (
	ctx: unknown,
	source: 'endpoint' | 'webhook',
) => Promise<string>;

function builder(options: Parameters<typeof assetfeed>[0] = {}): Builder {
	return assetfeed(options).keyBuilder as unknown as Builder;
}

describe('assetfeed key builder', () => {
	it('uses the key option first', async () => {
		await expect(
			builder({ key: 'opt-key' })(
				{ authType: 'api_key', keys: { get_api_key: async () => 'stored' } },
				'endpoint',
			),
		).resolves.toBe('opt-key');
	});

	it('falls back to the stored key', async () => {
		await expect(
			builder()(
				{ authType: 'api_key', keys: { get_api_key: async () => 'stored' } },
				'endpoint',
			),
		).resolves.toBe('stored');
	});

	it('throws when the stored key is missing', async () => {
		await expect(
			builder()(
				{ authType: 'api_key', keys: { get_api_key: async () => undefined } },
				'endpoint',
			),
		).rejects.toThrow(/api_key/);
	});

	it('has no webhook key', async () => {
		await expect(
			builder()({ authType: 'api_key', keys: {} }, 'webhook'),
		).resolves.toBe('');
	});
});
