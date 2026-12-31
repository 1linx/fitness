import { verify } from '@node-rs/argon2';
import { createHash, randomBytes } from 'node:crypto';
import { db, now } from './db.ts';

export const COOKIE = '__Host-fitness';
const DAYS = 90;

export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');
export const later = (ms: number) => new Date(Date.now() + ms).toISOString();

export async function checkPassword(password: string): Promise<boolean> {
	const row = db().prepare('SELECT password_hash FROM auth_owner WHERE id = 1').get() as
		| { password_hash: string }
		| undefined;
	return !!row && password.length <= 1000 && (await verify(row.password_hash, password));
}

export function startSession(): { token: string; maxAge: number } {
	const token = newToken();
	db().prepare('DELETE FROM auth_sessions WHERE expires_at < ?').run(now());
	db().prepare('INSERT INTO auth_sessions VALUES (?, ?, ?)').run(hashToken(token), now(), later(DAYS * 86_400_000));
	return { token, maxAge: DAYS * 86_400 };
}

export const validSession = (token: string | undefined) =>
	!!token &&
	!!db().prepare('SELECT 1 FROM auth_sessions WHERE token_hash = ? AND expires_at > ?').get(hashToken(token), now());

export const endSession = (token: string | undefined) =>
	token && db().prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(hashToken(token));

const hits = new Map<string, { n: number; until: number }>();

/** Fixed-window limit held in memory. One process, one user, so that is enough. */
export function allowed(key: string, max: number, windowMs: number): boolean {
	const t = Date.now();
	if (hits.size > 5000) for (const [k, v] of hits) if (v.until < t) hits.delete(k);
	const h = hits.get(key);
	if (!h || h.until < t) {
		hits.set(key, { n: 1, until: t + windowMs });
		return true;
	}
	return ++h.n <= max;
}
