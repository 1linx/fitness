import type { RequestHandler } from './$types';
import { COOKIE, endSession } from '#lib/server/auth.ts';

export const POST: RequestHandler = ({ cookies }) => {
	endSession(cookies.get(COOKIE));
	cookies.delete(COOKIE, { path: '/', secure: true });
	return Response.json({ ok: true });
};
