import type { RequestHandler } from './$types';
import { allowed, checkPassword, COOKIE, startSession } from '#lib/server/auth.ts';
import { tooMany } from '#lib/server/http.ts';

const WINDOW = 15 * 60_000;

export const POST: RequestHandler = async ({ request, cookies, getClientAddress }) => {
	if (!allowed(`login:${getClientAddress()}`, 10, WINDOW) || !allowed('login', 50, WINDOW)) return tooMany();
	const body = await request.json().catch(() => null);
	if (typeof body?.password !== 'string' || !(await checkPassword(body.password)))
		return Response.json({ message: "That password isn't right" }, { status: 403 });
	const { token, maxAge } = startSession();
	cookies.set(COOKIE, token, { path: '/', httpOnly: true, secure: true, sameSite: 'lax', maxAge });
	return Response.json({ ok: true });
};
