import { z } from 'zod';
import type { RequestHandler } from './$types';
import { allowed } from '#lib/server/auth.ts';
import { tooMany } from '#lib/server/http.ts';
import { redirectAllowed, registerClient, SCOPE } from '#lib/server/oauth.ts';

const Body = z.object({
	client_name: z.string().max(200).optional(),
	redirect_uris: z.array(z.string().max(500)).min(1).max(5)
});

export const POST: RequestHandler = async ({ request, getClientAddress }) => {
	if (!allowed(`register:${getClientAddress()}`, 20, 3_600_000) || !allowed('register', 100, 3_600_000)) return tooMany();
	const body = Body.safeParse(await request.json().catch(() => null));
	if (!body.success)
		return Response.json({ error: 'invalid_client_metadata', error_description: 'redirect_uris is required' }, { status: 400 });
	if (!body.data.redirect_uris.every(redirectAllowed))
		return Response.json({ error: 'invalid_redirect_uri', error_description: 'That redirect address is not allowed' }, { status: 400 });
	const client = registerClient(body.data.client_name ?? 'Unnamed app', body.data.redirect_uris);
	return Response.json(
		{
			client_id: client.id,
			client_id_issued_at: Math.floor(Date.now() / 1000),
			client_name: client.name,
			redirect_uris: client.redirectUris,
			grant_types: ['authorization_code', 'refresh_token'],
			response_types: ['code'],
			token_endpoint_auth_method: 'none',
			scope: SCOPE
		},
		{ status: 201 }
	);
};
