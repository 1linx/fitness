import OAuth2Server from '@node-oauth/oauth2-server';
import { OAuthError, OAuthErrorCode, type AuthInfo } from '@modelcontextprotocol/server';
import { hashToken, later, newToken } from './auth.ts';
import { config } from './config.ts';
import { db, now } from './db.ts';

// Token issue, PKCE checks and refresh rotation are done by @node-oauth/oauth2-server.
// This file stores its data (hashes only) and handles registration and consent.

export const CLAUDE_REDIRECT = 'https://claude.ai/api/mcp/auth_callback';
export const SCOPE = 'fitness';
const ACCESS_SECONDS = 3600;
const REFRESH_SECONDS = 60 * 86_400;
const CODE_MS = 5 * 60_000;
/** Two copies of the same refresh racing each other is normal. Later than this looks like theft. */
const REUSE_GRACE_MS = 60_000;

export const redirectAllowed = (uri: string) => uri === CLAUDE_REDIRECT || config.extraRedirectUris.includes(uri);

export const resourceUrl = (origin: string) => `${origin}/mcp`;
export const resourceMetadataUrl = (origin: string) => `${origin}/.well-known/oauth-protected-resource`;

export const protectedResource = (origin: string) => ({
	resource: resourceUrl(origin),
	authorization_servers: [origin],
	scopes_supported: [SCOPE],
	bearer_methods_supported: ['header'],
	resource_name: 'Fitness'
});

export const authorizationServer = (origin: string) => ({
	issuer: origin,
	authorization_endpoint: `${origin}/oauth/authorize`,
	token_endpoint: `${origin}/oauth/token`,
	registration_endpoint: `${origin}/oauth/register`,
	response_types_supported: ['code'],
	response_modes_supported: ['query'],
	grant_types_supported: ['authorization_code', 'refresh_token'],
	token_endpoint_auth_methods_supported: ['none'],
	code_challenge_methods_supported: ['S256'],
	scopes_supported: [SCOPE],
	authorization_response_iss_parameter_supported: true
});

type ClientRow = { id: string; name: string; redirect_uris_json: string };
export type OAuthClient = { id: string; name: string; redirectUris: string[] };

export function getClient(id: string): OAuthClient | null {
	const r = db().prepare('SELECT * FROM auth_clients WHERE id = ?').get(id) as ClientRow | undefined;
	return r ? { id: r.id, name: r.name, redirectUris: JSON.parse(r.redirect_uris_json) } : null;
}

export function registerClient(name: string, redirectUris: string[]): OAuthClient {
	// Clients that never got as far as consent are clutter after a day.
	db()
		.prepare('DELETE FROM auth_clients WHERE created_at < ? AND id NOT IN (SELECT client_id FROM auth_grants)')
		.run(later(-86_400_000));
	const client = { id: crypto.randomUUID(), name, redirectUris };
	db().prepare('INSERT INTO auth_clients VALUES (?, ?, ?, ?)').run(client.id, name, JSON.stringify(redirectUris), now());
	return client;
}

/** Called only after Al presses Allow. Returns the one-time code. */
export function approve(client: OAuthClient, redirectUri: string, challenge: string): string {
	const code = newToken();
	const grant = crypto.randomUUID();
	db().transaction(() => {
		db().prepare('INSERT INTO auth_grants (id, client_id, created_at) VALUES (?, ?, ?)').run(grant, client.id, now());
		db()
			.prepare('INSERT INTO auth_codes (code_hash, grant_id, redirect_uri, code_challenge, expires_at) VALUES (?, ?, ?, ?, ?)')
			.run(hashToken(code), grant, redirectUri, challenge, later(CODE_MS));
	})();
	return code;
}

export function connections() {
	return db()
		.prepare(
			`SELECT g.id, c.name, g.created_at, g.last_used_at FROM auth_grants g JOIN auth_clients c ON c.id = g.client_id
			 WHERE g.revoked_at IS NULL AND EXISTS (SELECT 1 FROM auth_tokens t WHERE t.grant_id = g.id AND t.expires_at > ?)
			 ORDER BY g.created_at DESC`
		)
		.all(now()) as { id: string; name: string; created_at: string; last_used_at: string | null }[];
}

export function revokeGrant(id: string) {
	db().transaction(() => {
		db().prepare('UPDATE auth_grants SET revoked_at = COALESCE(revoked_at, ?) WHERE id = ?').run(now(), id);
		db().prepare('DELETE FROM auth_tokens WHERE grant_id = ?').run(id);
		db().prepare('DELETE FROM auth_codes WHERE grant_id = ?').run(id);
	})();
}

type TokenRow = { token_hash: string; grant_id: string; expires_at: string; used_at: string | null; client_id: string };
const findToken = (token: string, kind: 'access' | 'refresh') =>
	db()
		.prepare(
			`SELECT t.*, g.client_id FROM auth_tokens t JOIN auth_grants g ON g.id = t.grant_id
			 WHERE t.token_hash = ? AND t.kind = ? AND g.revoked_at IS NULL`
		)
		.get(hashToken(token), kind) as TokenRow | undefined;

const asClient = (id: string) => {
	const c = getClient(id);
	return c && { ...c, grants: ['authorization_code', 'refresh_token'] };
};
// The library passes "user" from the code or refresh token to saveToken. Here it carries the grant.
type GrantUser = { grant: string };

const server = new OAuth2Server({
	// Also refuses the weaker "plain" method, which is off by default.
	requirePKCE: true,
	accessTokenLifetime: ACCESS_SECONDS,
	refreshTokenLifetime: REFRESH_SECONDS,
	requireClientAuthentication: { authorization_code: false, refresh_token: false },
	model: {
		generateAccessToken: async () => newToken(),
		generateRefreshToken: async () => newToken(),
		getClient: async (id: string) => asClient(id) ?? false,
		saveAuthorizationCode: async () => false,
		async getAuthorizationCode(code: string) {
			const r = db()
				.prepare('SELECT c.*, g.client_id FROM auth_codes c JOIN auth_grants g ON g.id = c.grant_id WHERE code_hash = ? AND g.revoked_at IS NULL')
				.get(hashToken(code)) as
				| { grant_id: string; redirect_uri: string; code_challenge: string; expires_at: string; used_at: string | null; client_id: string }
				| undefined;
			if (!r) return false;
			if (r.used_at) {
				// A code used twice means it leaked.
				revokeGrant(r.grant_id);
				return false;
			}
			return {
				authorizationCode: code,
				expiresAt: new Date(r.expires_at),
				redirectUri: r.redirect_uri,
				codeChallenge: r.code_challenge,
				codeChallengeMethod: 'S256',
				scope: [SCOPE],
				client: asClient(r.client_id)!,
				user: { grant: r.grant_id } satisfies GrantUser
			};
		},
		revokeAuthorizationCode: async (c: { authorizationCode: string }) =>
			db().prepare('UPDATE auth_codes SET used_at = ? WHERE code_hash = ? AND used_at IS NULL').run(now(), hashToken(c.authorizationCode)).changes === 1,
		async getRefreshToken(token: string) {
			const r = findToken(token, 'refresh');
			if (!r) return false;
			if (r.used_at) {
				if (Date.now() - Date.parse(r.used_at) > REUSE_GRACE_MS) revokeGrant(r.grant_id);
				return false;
			}
			return {
				refreshToken: token,
				refreshTokenExpiresAt: new Date(r.expires_at),
				scope: [SCOPE],
				client: asClient(r.client_id)!,
				user: { grant: r.grant_id } satisfies GrantUser
			};
		},
		revokeToken: async (t: { refreshToken: string }) =>
			db().prepare('UPDATE auth_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL').run(now(), hashToken(t.refreshToken)).changes === 1,
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		async saveToken(token: any, client: any, user: any) {
			const put = db().prepare('INSERT INTO auth_tokens (token_hash, kind, grant_id, expires_at) VALUES (?, ?, ?, ?)');
			db().transaction(() => {
				db().prepare('DELETE FROM auth_tokens WHERE expires_at < ?').run(now());
				put.run(hashToken(token.accessToken), 'access', user.grant, token.accessTokenExpiresAt.toISOString());
				put.run(hashToken(token.refreshToken), 'refresh', user.grant, token.refreshTokenExpiresAt.toISOString());
			})();
			return { ...token, client, user };
		},
		getAccessToken: async () => false
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
	} as any
});

export async function tokenResponse(headers: Record<string, string>, body: Record<string, string>) {
	const res = new OAuth2Server.Response({ headers: {} });
	try {
		await server.token(new OAuth2Server.Request({ method: 'POST', query: {}, headers, body }), res);
	} catch {
		// The library has already put a standard OAuth error in the response.
	}
	return { status: res.status ?? 200, body: res.body as Record<string, unknown> };
}

export async function verifyAccessToken(token: string, origin: string): Promise<AuthInfo> {
	const r = findToken(token, 'access');
	if (!r || r.expires_at <= now()) throw new OAuthError(OAuthErrorCode.InvalidToken, 'Token is invalid, expired or revoked');
	db().prepare('UPDATE auth_grants SET last_used_at = ? WHERE id = ?').run(now(), r.grant_id);
	return {
		token,
		clientId: r.client_id,
		scopes: [SCOPE],
		expiresAt: Math.floor(Date.parse(r.expires_at) / 1000),
		resource: new URL(resourceUrl(origin))
	};
}
