import type {
	AuthTypes,
	CorsairErrorHandler,
	CorsairPlugin,
	CorsairPluginContext,
	KeyBuilderContext,
	PluginAuthConfig,
	PluginPermissionsConfig,
	RequiredPluginEndpointMeta,
	RequiredPluginEndpointSchemas,
} from 'corsair/core';
import { AuthMissingError } from 'corsair/core';
import { tryGetStoredKey } from './client';
import { assetfeedEndpointsNested } from './endpoints';
import {
	EndpointInputSchemas as Inputs,
	EndpointOutputSchemas as Outputs,
} from './endpoints/types';
import { errorHandlers } from './error-handlers';
import { AssetFeedSchema } from './schema';

export type AssetFeedPluginOptions = {
	authType?: 'api_key';
	/** AssetFeed API key, sent as `Authorization: Bearer`. */
	key?: string;
	hooks?: InternalAssetFeedPlugin['hooks'];
	errorHandlers?: CorsairErrorHandler;
	permissions?: PluginPermissionsConfig<typeof assetfeedEndpointsNested>;
};

export const assetfeedAuthConfig = {
	api_key: {},
} as const satisfies PluginAuthConfig;

export type AssetFeedContext = CorsairPluginContext<
	typeof AssetFeedSchema,
	AssetFeedPluginOptions,
	undefined,
	typeof assetfeedAuthConfig
>;

export type AssetFeedKeyBuilderContext = KeyBuilderContext<
	AssetFeedPluginOptions,
	typeof assetfeedAuthConfig
>;

const ids = ['rerank.create'] as const;

export const assetfeedEndpointSchemas = Object.fromEntries(
	ids.map((id) => [id, { input: Inputs[id], output: Outputs[id] }]),
) as {
	[P in (typeof ids)[number]]: {
		input: (typeof Inputs)[P];
		output: (typeof Outputs)[P];
	};
} satisfies RequiredPluginEndpointSchemas<typeof assetfeedEndpointsNested>;

export const assetfeedEndpointMeta = {
	'rerank.create': {
		riskLevel: 'read',
		description: 'Score documents against a query and return the order',
	},
} as const satisfies RequiredPluginEndpointMeta<
	typeof assetfeedEndpointsNested
>;

const defaultAuthType: AuthTypes = 'api_key' as const;

export type BaseAssetFeedPlugin<T extends AssetFeedPluginOptions> =
	CorsairPlugin<
		'assetfeed',
		typeof AssetFeedSchema,
		typeof assetfeedEndpointsNested,
		{},
		T,
		typeof defaultAuthType,
		typeof assetfeedAuthConfig
	>;

export type InternalAssetFeedPlugin =
	BaseAssetFeedPlugin<AssetFeedPluginOptions>;
export type ExternalAssetFeedPlugin<T extends AssetFeedPluginOptions> =
	BaseAssetFeedPlugin<T>;

export function assetfeed<const T extends AssetFeedPluginOptions>(
	// `{}` satisfies every option, all optional; the cast only adds the caller's
	// literal type T, which TypeScript can't infer for a default value.
	incomingOptions: AssetFeedPluginOptions & T = {} as AssetFeedPluginOptions &
		T,
): ExternalAssetFeedPlugin<T> {
	const options = {
		...incomingOptions,
		authType: incomingOptions.authType ?? defaultAuthType,
	};
	return {
		id: 'assetfeed',
		authConfig: assetfeedAuthConfig,
		schema: AssetFeedSchema,
		options,
		hooks: options.hooks,
		endpoints: assetfeedEndpointsNested,
		webhooks: {},
		endpointMeta: assetfeedEndpointMeta,
		endpointSchemas: assetfeedEndpointSchemas,
		errorHandlers: (() => {
			const { DEFAULT: builtInDefault, ...specific } = errorHandlers;
			const { DEFAULT: callerDefault, ...caller } = options.errorHandlers ?? {};
			return {
				...specific,
				...caller,
				DEFAULT: callerDefault ?? builtInDefault,
			};
		})(),
		keyBuilder: async (ctx: AssetFeedKeyBuilderContext, source) => {
			if (source !== 'endpoint') return '';
			if (options.key?.trim()) return options.key;
			const stored = await tryGetStoredKey(ctx.keys?.get_api_key);
			if (stored) return stored;
			throw new AuthMissingError('assetfeed', 'api_key');
		},
	} satisfies InternalAssetFeedPlugin;
}
