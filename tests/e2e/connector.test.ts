import { Client, StreamableHTTPClientTransport, type OAuthClientProvider } from '@modelcontextprotocol/client';
import { expect, test } from '@playwright/test';
import { createHash, randomBytes } from 'node:crypto';
import type { State } from '../../src/lib/types.ts';
import { gpsPhoto, signIn } from './shared.ts';

const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';
const form = (data: Record<string, string>) => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data).toString() });

test('sign-in, tools, rotation and revoking, the way Claude does it', async ({ page, baseURL }) => {
	const mcp = `${baseURL}/mcp`;

	// Discovery starts from a 401.
	const refused = await fetch(mcp, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
	expect(refused.status).toBe(401);
	expect(refused.headers.get('www-authenticate')).toBe(`Bearer resource_metadata="${baseURL}/.well-known/oauth-protected-resource"`);
	const resource = await (await fetch(`${baseURL}/.well-known/oauth-protected-resource`)).json();
	expect(resource.resource).toBe(mcp);
	const as = await (await fetch(`${resource.authorization_servers[0]}/.well-known/oauth-authorization-server`)).json();
	expect(as.code_challenge_methods_supported).toEqual(['S256']);

	// Registration takes Claude's address and nothing else.
	const register = (uri: string) =>
		fetch(as.registration_endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Claude', redirect_uris: [uri] }) });
	for (const bad of ['https://evil.example/cb', `${CALLBACK}/x`, 'http://claude.ai/api/mcp/auth_callback', 'http://localhost:6274/oauth/callback'])
		expect((await register(bad)).status, bad).toBe(400);
	const { client_id } = await (await register(CALLBACK)).json();

	const verifier = randomBytes(32).toString('base64url');
	const authorize = (over: Record<string, string> = {}) =>
		`${as.authorization_endpoint}?${new URLSearchParams({ response_type: 'code', client_id, redirect_uri: CALLBACK, state: 'st', scope: 'fitness', resource: mcp, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', ...over })}`;
	expect((await fetch(authorize({ redirect_uri: 'https://evil.example/cb' }), { redirect: 'manual' })).status).toBe(400);
	const plain = await fetch(authorize({ code_challenge_method: 'plain' }), { redirect: 'manual' });
	expect(plain.headers.get('location')).toContain('error=invalid_request');

	// Consent needs Al's login, and names where it goes back to.
	const allow = async () => {
		// The browser only makes this request if the page's security policy lets the form lead there.
		const [request] = await Promise.all([
			page.waitForRequest((r) => r.url().startsWith(`${CALLBACK}?`)),
			page.getByRole('button', { name: 'Allow', exact: true }).click()
		]);
		// claude.ai is blocked in tests, so let Chrome's error page settle before moving on.
		await expect.poll(() => page.url()).toContain('chrome-error');
		return new URL(request.url()).searchParams;
	};
	await signIn(page, authorize());
	await expect(page.getByText('claude.ai')).toBeVisible();
	const landed = await allow();
	expect(landed.get('state')).toBe('st');
	expect(landed.get('iss')).toBe(baseURL);
	const code = landed.get('code')!;

	const exchange = { grant_type: 'authorization_code', client_id, code, redirect_uri: CALLBACK, code_verifier: verifier, resource: mcp };
	const wrong = await fetch(as.token_endpoint, form({ ...exchange, code_verifier: randomBytes(32).toString('base64url') }));
	expect(await wrong.json()).toMatchObject({ error: 'invalid_grant' });
	// The library spends a code on a failed check, so take a fresh one.
	await page.goto(authorize());
	const again = await allow();
	const res = await fetch(as.token_endpoint, form({ ...exchange, code: again.get('code')! }));
	expect(res.status).toBe(200);
	const tokens = await res.json();
	expect(tokens).toMatchObject({ token_type: 'Bearer', access_token: expect.any(String), refresh_token: expect.any(String), expires_in: expect.any(Number) });

	const next = await (await fetch(as.token_endpoint, form({ grant_type: 'refresh_token', client_id, refresh_token: tokens.refresh_token }))).json();
	expect(next.refresh_token).not.toBe(tokens.refresh_token);
	const reused = await fetch(as.token_endpoint, form({ grant_type: 'refresh_token', client_id, refresh_token: tokens.refresh_token }));
	expect(reused.status).toBe(400);
	expect(await reused.json()).toMatchObject({ error: 'invalid_grant' });

	// Al logs a meal with a photo.
	await page.goto('/');
	const ids = { meal: crypto.randomUUID(), photo: crypto.randomUUID() };
	const sync = (kind: string, data: unknown) =>
		page.evaluate(([k, d]) => fetch('/api/sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: crypto.randomUUID(), kind: k, data: d }) }).then((r) => r.status), [kind, data] as const);
	const today = new Date().toISOString();
	expect(await sync('meal.save', { id: ids.meal, local_date: today.slice(0, 10), eaten_at: today, description: 'Connector lunch', photos_expected: 1 })).toBe(200);
	expect(
		await page.evaluate(([u, b]) => fetch(u, { method: 'PUT', headers: { 'content-type': 'image/jpeg' }, body: new Uint8Array(b) }).then((r) => r.status), [`/api/photos/${ids.photo}?meal=${ids.meal}`, [...(await gpsPhoto())]] as const)
	).toBe(200);

	// Claude connects with the official client.
	const client = new Client({ name: 'test', version: '1' });
	await client.connect(new StreamableHTTPClientTransport(new URL(mcp), { requestInit: { headers: { authorization: `Bearer ${next.access_token}` } } }));
	expect(client.getInstructions()).toContain('get_overview first');
	const { tools } = await client.listTools();
	expect(tools.map((t) => t.name).sort()).toEqual(['get_day', 'get_meal_photo', 'get_overview', 'get_pending_meals', 'get_plan', 'get_summary', 'get_training_history', 'log_entry', 'propose_plan_change', 'save_coach_note', 'save_meal_estimate']);
	for (const t of tools) expect([typeof t.annotations?.readOnlyHint, t.annotations?.destructiveHint], t.name).toEqual(['boolean', false]);

	type Out = { isError?: boolean; content: { type: string; text?: string; data?: string; mimeType?: string }[] };
	const call = async (name: string, args: Record<string, unknown> = {}) => (await client.callTool({ name, arguments: args })) as unknown as Out;
	const data = async (name: string, args = {}) => JSON.parse((await call(name, args)).content[0].text!);

	expect(await data('get_overview')).toMatchObject({ targets: { kcal: 2500 }, current_week: { start_date: '2027-01-04' } });
	const pending = await data('get_pending_meals');
	expect(pending.meals.find((m: { meal_id: string }) => m.meal_id === ids.meal)).toMatchObject({ photo_ids: [ids.photo] });
	const photo = (await call('get_meal_photo', { photo_id: ids.photo })).content[0];
	expect(photo).toMatchObject({ type: 'image', mimeType: 'image/jpeg' });
	expect(Buffer.from(photo.data!, 'base64').length).toBeLessThanOrEqual(80_000);

	const estimate = { meal_id: ids.meal, kcal_low: 500, kcal_mid: 610, kcal_high: 750, protein_g: 31, items: [{ name: 'Curry', kcal: 610 }], confidence: 'medium', assumptions: 'One bowl' };
	expect(await data('save_meal_estimate', estimate)).toMatchObject({ saved: true });
	await page.goto(`/day/${today.slice(0, 10)}`);
	await expect(page.getByRole('button', { name: /Connector lunch.*610 kcal/ })).toBeVisible();

	// Al's own numbers can't be overwritten.
	await page.getByRole('button', { name: /Connector lunch/ }).click();
	await page.getByLabel('Calories').fill('700');
	await page.getByRole('button', { name: 'Save my numbers' }).click();
	await expect(page.getByRole('button', { name: /Connector lunch.*700 kcal/ })).toBeVisible();
	await expect.poll(async () => (await data('get_day', { date: today.slice(0, 10) })).meals[0].status).toBe('confirmed');
	expect(await call('save_meal_estimate', estimate)).toMatchObject({ isError: true });

	const entry = { client_id: 'chat-entry-1', kind: 'weight', payload: { weight_kg: 70.4 } };
	expect(await data('log_entry', entry)).toMatchObject({ saved: true });
	expect(await data('log_entry', entry)).toMatchObject({ saved: false, already_logged: true });
	expect(await call('log_entry', { client_id: 'chat-entry-2', kind: 'drink', payload: { name: 'Pint' } })).toMatchObject({ isError: true });
	await data('save_coach_note', { kind: 'encouragement', body: 'Strong first week.' });
	await data('propose_plan_change', { change_json: { rest_seconds: { default: 90 } }, reason: 'You said rests felt short.' });
	expect((await data('get_plan')).rest_seconds.default).toBe(75);

	await page.goto('/coach');
	await expect(page.getByText('Strong first week.')).toBeVisible();
	await page.getByRole('button', { name: 'Accept' }).click();
	await expect.poll(async () => (await data('get_plan')).rest_seconds.default).toBe(90);

	// Revoking stops the very next call.
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Revoke' }).click();
	await expect(page.getByText('Not connected.')).toBeVisible();
	await expect(call('get_overview')).rejects.toThrow();
	expect((await fetch(as.token_endpoint, form({ grant_type: 'refresh_token', client_id, refresh_token: next.refresh_token }))).status).toBe(400);

	// The export has the data and none of the secrets.
	const zip = await page.evaluate(() => fetch('/api/export').then((r) => r.arrayBuffer()).then((b) => new TextDecoder('latin1').decode(b)));
	expect(zip).toContain('fitness.json');
	const s: State = await page.evaluate(() => fetch('/api/state').then((r) => r.json()));
	expect(s.instant.available).toBe(false);
});

test('refuses cross-site writes and signed-out reads', async ({ request }) => {
	for (const p of ['/api/state', '/api/export', '/api/progress', '/api/connections']) expect((await request.get(p)).status(), p).toBe(401);
	const evil = await request.post('/api/login', { headers: { origin: 'https://evil.example' }, data: { password: 'correct horse battery' } });
	expect(evil.status()).toBe(403);
	const page = await request.get('/');
	expect(page.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
});

test('the official MCP client can sign in by itself', async ({ page, baseURL }) => {
	const kept: Record<string, unknown> = {};
	let sentTo: URL | undefined;
	const provider = {
		redirectUrl: CALLBACK,
		clientMetadata: { client_name: 'SDK client', redirect_uris: [CALLBACK], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' },
		clientInformation: () => kept.client,
		saveClientInformation: (c: unknown) => void (kept.client = c),
		tokens: () => kept.tokens,
		saveTokens: (t: unknown) => void (kept.tokens = t),
		redirectToAuthorization: (url: URL) => void (sentTo = url),
		saveCodeVerifier: (v: string) => void (kept.verifier = v),
		codeVerifier: () => kept.verifier,
		saveDiscoveryState: (d: unknown) => void (kept.discovery = d),
		discoveryState: () => kept.discovery
	} as unknown as OAuthClientProvider;
	const url = new URL(`${baseURL}/mcp`);
	const transport = new StreamableHTTPClientTransport(url, { authProvider: provider });
	await expect(new Client({ name: 'test', version: '1' }).connect(transport)).rejects.toThrow();
	expect(sentTo?.pathname).toBe('/oauth/authorize');

	await signIn(page, sentTo!.href);
	const [request] = await Promise.all([
		page.waitForRequest((r) => r.url().startsWith(`${CALLBACK}?`)),
		page.getByRole('button', { name: 'Allow', exact: true }).click()
	]);
	await transport.finishAuth(new URL(request.url()).searchParams);

	const client = new Client({ name: 'test', version: '1' });
	await client.connect(new StreamableHTTPClientTransport(url, { authProvider: provider }));
	expect((await client.listTools()).tools).toHaveLength(11);
	await client.close();
});
