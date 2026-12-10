import { AuthMissingError } from 'corsair/core';
import type { ApiRequestOptions, OpenAPIConfig } from 'corsair/http';
import { ApiError, request } from 'corsair/http';
import { z } from 'zod';

/** AssetFeed models API. https://assetfeed.com/models/reranker/api */
export const ASSETFEED_BASE = 'https://api.assetfeed.com';

export async function assetfeedRequest<T>(
	path: string,
	key: string,
	// `unknown` because each endpoint sends its own validated input shape.
	body: Record<string, unknown>,
): Promise<T> {
	const token = key.trim();
	if (!token) throw new AuthMissingError('assetfeed', 'api_key');
	// A control character makes the Headers constructor throw a TypeError that
	// quotes the whole header, key included.
	if (/[\u0000-\u001f\u007f]/.test(token)) {
		throw new Error('assetfeed: the API key contains a control character');
	}
	const config: OpenAPIConfig = {
		BASE: ASSETFEED_BASE,
		VERSION: '1',
		WITH_CREDENTIALS: false,
		CREDENTIALS: 'omit',
		HEADERS: {
			Accept: 'application/json',
			Authorization: `Bearer ${token}`,
		},
	};
	const options: ApiRequestOptions = {
		method: 'POST',
		url: path,
		body,
		mediaType: 'application/json',
	};
	try {
		return await request<T>(config, options);
	} catch (error) {
		if (error instanceof ApiError) throw withoutRequestData(error, token);
		throw error;
	}
}

// `unknown` because an error body is whatever JSON (or text) the API sent.
export function providerMessage(body: unknown): string | undefined {
	if (typeof body === 'string') return body.trim() || undefined;
	if (!body || typeof body !== 'object') return undefined;
	const message = (body as { message?: unknown }).message;
	return typeof message === 'string' && message.trim() ? message : undefined;
}

const EMAIL_PATTERN = /[^\s@'"<>()]+@[^\s@'"<>()]+\.[a-z]{2,}/gi;

// Keeps the status and Retry-After that core's handlers read; drops the rest
// of the error body, and scrubs the key and any email address from the message.
function withoutRequestData(error: ApiError, key: string): ApiError {
	const detail = providerMessage(error.body)
		?.split(key)
		.join('[redacted]')
		.replace(EMAIL_PATTERN, '[email]')
		.slice(0, 300);
	return new ApiError(
		{
			method: error.request.method,
			url: error.request.url.split('?')[0] ?? '',
		},
		{
			url: error.url.split('?')[0] ?? '',
			ok: false,
			status: error.status,
			statusText: error.statusText,
			body: detail ? { message: detail } : undefined,
		},
		detail
			? `AssetFeed HTTP ${error.status}: ${detail}`
			: `AssetFeed HTTP ${error.status}`,
		{
			retryAfter: error.retryAfter,
			rateLimitReset: error.rateLimitReset,
			rateLimitRemaining: error.rateLimitRemaining,
			rateLimitLimit: error.rateLimitLimit,
		},
	);
}

// Matches only core's "no DEK on this account" error
// (core/auth/key-manager.ts: `No DEK found for account ...`). An account that
// was never given a stored key has no DEK, which means "no stored key"; any
// other failure (decryption, database) is real and propagates.
const NO_DEK_ERROR_PATTERN = /no dek found/i;

export async function tryGetStoredKey(
	getter: (() => Promise<string | null | undefined>) | undefined,
): Promise<string | undefined> {
	if (!getter) return undefined;
	try {
		const value = await getter();
		return value?.trim() || undefined;
	} catch (error) {
		if (error instanceof Error && NO_DEK_ERROR_PATTERN.test(error.message))
			return undefined;
		throw error;
	}
}

// The documented rerank reply. A reply that doesn't match is an error, never
// an empty success (R8).
const RerankResponse = z.object({
	results: z.array(
		z.object({ index: z.number().int(), relevance_score: z.number() }),
	),
});

/** Each document's index and score, in the order the API returned them. */
// `unknown` because the reply is unchecked JSON until the schema accepts it.
export function projectRerank(body: unknown): {
	results: { index: number; score: number }[];
} {
	const parsed = RerankResponse.safeParse(body);
	if (!parsed.success) {
		// The issues are left out: they can quote values from the reply.
		throw new Error('assetfeed: unexpected rerank response from AssetFeed');
	}
	return {
		results: parsed.data.results.map((row) => ({
			index: row.index,
			score: row.relevance_score,
		})),
	};
}
