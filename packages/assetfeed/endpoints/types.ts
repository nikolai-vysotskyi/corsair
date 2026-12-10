import { z } from 'zod';

export const RerankInput = z.object({
	model: z
		.string()
		.min(1)
		.describe('Rerank model id, for example assetfeed/assetfeed-rerank-v1'),
	query: z.string().min(1),
	documents: z
		.array(z.string().min(1))
		.min(1)
		.max(100)
		.describe('Documents to score, up to 100 per call'),
	top_n: z
		.number()
		.int()
		.positive()
		.optional()
		.describe('Return only the top_n highest-scoring documents'),
});

export const RerankOutput = z.object({
	results: z.array(
		z.object({
			index: z.number().describe('Position of the document in the input'),
			score: z.number().describe('Relevance score'),
		}),
	),
});

export const EndpointInputSchemas = {
	'rerank.create': RerankInput,
};

export const EndpointOutputSchemas = {
	'rerank.create': RerankOutput,
};
