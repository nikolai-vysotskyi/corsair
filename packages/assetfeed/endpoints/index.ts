import type { CorsairEndpoint } from 'corsair/core';
import type { z } from 'zod';
import type { AssetFeedContext } from '..';
import { assetfeedRequest, projectRerank } from '../client';
import { RerankInput, RerankOutput } from './types';

type Endpoint<I extends z.ZodType, O extends z.ZodType> = CorsairEndpoint<
	AssetFeedContext,
	z.input<I>,
	z.output<O>
>;

const rerank: Endpoint<typeof RerankInput, typeof RerankOutput> = async (
	ctx,
	raw,
) => {
	const parsed = RerankInput.parse(raw);
	// `unknown` until projectRerank checks the reply against the documented shape.
	const body = await assetfeedRequest<unknown>(
		'/api/v1/models/rerank',
		ctx.key,
		Object.fromEntries(
			Object.entries(parsed).filter(([, value]) => value !== undefined),
		),
	);
	return RerankOutput.parse(projectRerank(body));
};

export const assetfeedEndpointsNested = {
	rerank: { create: rerank },
} as const;
