import type { RequestHandler } from './$types';
import { api } from '#lib/server/http.ts';
import { readPhoto, savePhoto } from '#lib/server/photos.ts';

export const GET: RequestHandler = ({ params, request, url }) =>
	api(async () => {
		const kind = url.searchParams.has('small') ? 'coach' : 'full';
		const data = await readPhoto(params.id, kind);
		// no-cache makes the browser ask again each time, so a signed-out phone can't show it.
		const headers = { 'content-type': 'image/jpeg', 'cache-control': 'private, no-cache', etag: `"${params.id}-${kind}"` };
		if (request.headers.get('if-none-match') === headers.etag) return new Response(null, { status: 304, headers });
		return new Response(new Uint8Array(data), { headers });
	});

export const PUT: RequestHandler = ({ params, request, url }) =>
	api(async () => savePhoto(params.id, url.searchParams.get('meal') ?? '', Buffer.from(await request.arrayBuffer())));
