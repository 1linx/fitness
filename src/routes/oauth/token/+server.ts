import type { RequestHandler } from './$types';
import { allowed } from '#lib/server/auth.ts';
import { tooMany } from '#lib/server/http.ts';
import { resourceUrl, tokenResponse } from '#lib/server/oauth.ts';

export const POST: RequestHandler = async ({ request, url, getClientAddress }) => {
	if (!allowed(`token:${getClientAddress()}`, 60, 60_000)) return tooMany();
	const raw = await request.text();
	const body = Object.fromEntries(new URLSearchParams(raw));
	const headers = { 'cache-control': 'no-store', pragma: 'no-cache' };
	if (body.resource && body.resource.replace(/\/$/, '') !== resourceUrl(url.origin))
		return Response.json({ error: 'invalid_target', error_description: 'Unknown resource' }, { status: 400, headers });
	const out = await tokenResponse(
		{ 'content-type': request.headers.get('content-type') ?? '', 'content-length': String(raw.length) },
		body
	);
	return Response.json(out.body, { status: out.status, headers });
};
