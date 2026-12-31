import { UserError } from './errors.ts';

/** Runs a handler and turns expected problems into JSON errors. */
export async function api(fn: () => unknown): Promise<Response> {
	try {
		const out = await fn();
		return out instanceof Response ? out : Response.json(out ?? { ok: true });
	} catch (e) {
		if (e instanceof UserError) return Response.json({ message: e.message }, { status: e.status });
		throw e;
	}
}

export const tooMany = () =>
	Response.json({ error: 'slow_down', message: 'Too many tries. Wait a few minutes.' }, { status: 429, headers: { 'retry-after': '300' } });
