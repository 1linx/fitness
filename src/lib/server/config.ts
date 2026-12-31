import { resolve } from 'node:path';

const env = process.env;

/** USD per million tokens. From the Claude pricing page, checked 29 December 2026. */
const PRICES: Record<string, { input: number; output: number }> = {
	// Prompts up to 100,000 tokens. One meal is a few thousand.
	'claude-haiku-5-5': { input: 0.1, output: 0.5 },
	'claude-sonnet-5-6': { input: 2, output: 10 },
	'claude-opus-5-6': { input: 4, output: 20 }
};

function price(model: string) {
	const input = Number(env.ESTIMATE_PRICE_INPUT);
	const output = Number(env.ESTIMATE_PRICE_OUTPUT);
	return input > 0 && output > 0 ? { input, output } : (PRICES[model] ?? null);
}

const estimateModel = env.ESTIMATE_MODEL || 'claude-haiku-5-5';
const cap = Number(env.ESTIMATE_MONTHLY_CAP_USD || 2);

export const config = {
	databasePath: resolve(env.DATABASE_PATH || 'data/fitness.db'),
	photoDir: resolve(env.PHOTO_DIR || 'data/photos'),
	extraRedirectUris: (env.OAUTH_EXTRA_REDIRECT_URIS || '')
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean),
	estimate: {
		apiKey: env.ANTHROPIC_API_KEY || null,
		model: estimateModel,
		capUsd: Number.isFinite(cap) ? cap : 0,
		price: price(estimateModel)
	}
};
