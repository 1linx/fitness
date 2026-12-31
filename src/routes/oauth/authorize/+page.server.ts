import { error, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { approve, getClient, redirectAllowed, resourceUrl } from '#lib/server/oauth.ts';

type Checked = { client: NonNullable<ReturnType<typeof getClient>>; redirectUri: string; challenge: string; state: string | null };

function back(redirectUri: string, origin: string, params: Record<string, string | null>): never {
	const to = new URL(redirectUri);
	for (const [k, v] of Object.entries({ ...params, iss: origin })) if (v !== null) to.searchParams.set(k, v);
	redirect(303, to.href, { external: true });
}

/** An unknown client or address stops here and is never redirected to. */
function check(url: URL): Checked {
	const q = url.searchParams;
	const client = getClient(q.get('client_id') ?? '');
	const redirectUri = q.get('redirect_uri') ?? '';
	if (!client) error(400, 'This app is not registered. Remove the connector in Claude and add it again.');
	if (!client.redirectUris.includes(redirectUri) || !redirectAllowed(redirectUri))
		error(400, 'This app asked to return to an address that is not allowed.');
	const state = q.get('state');
	const fail = (code: string, why: string) => back(redirectUri, url.origin, { error: code, error_description: why, state });
	if (q.get('response_type') !== 'code') fail('unsupported_response_type', 'Only code is supported');
	const challenge = q.get('code_challenge') ?? '';
	if (q.get('code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(challenge))
		fail('invalid_request', 'PKCE with S256 is required');
	const resource = q.get('resource');
	if (resource && resource.replace(/\/$/, '') !== resourceUrl(url.origin)) fail('invalid_target', 'Unknown resource');
	return { client, redirectUri, challenge, state };
}

export const load: PageServerLoad = ({ url, locals }) => {
	const { client, redirectUri } = check(url);
	if (!locals.owner) redirect(303, `/login?next=${encodeURIComponent(url.pathname + url.search)}`);
	return { name: client.name, host: new URL(redirectUri).host };
};

export const actions: Actions = {
	default: async ({ url, locals, request }) => {
		const { client, redirectUri, challenge, state } = check(url);
		if (!locals.owner) error(401, 'Sign in first');
		if ((await request.formData()).get('decision') !== 'allow') back(redirectUri, url.origin, { error: 'access_denied', state });
		back(redirectUri, url.origin, { code: approve(client, redirectUri, challenge), state });
	}
};
