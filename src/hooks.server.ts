import type { Handle, HandleServerError, ServerInit } from '@sveltejs/kit/hooks';
import { COOKIE, validSession } from '#lib/server/auth.ts';
import { db } from '#lib/server/db.ts';
import { resumeEstimates } from '#lib/server/estimates.ts';

export const init: ServerInit = () => {
	db();
	resumeEstimates();
};

/** Called by Claude's servers with no cookie, so there is nothing for a hostile page to ride on. */
const NO_COOKIE = ['/mcp', '/oauth/token', '/oauth/register'];

export const handle: Handle = async ({ event, resolve }) => {
	const { pathname, origin } = event.url;
	const { method, headers } = event.request;
	const machine = NO_COOKIE.includes(pathname);

	if (!machine && !['GET', 'HEAD', 'OPTIONS'].includes(method) && headers.get('origin') !== origin)
		return Response.json({ message: 'Cross-site request refused' }, { status: 403 });

	event.locals.owner = !machine && validSession(event.cookies.get(COOKIE));
	if (pathname.startsWith('/api/') && pathname !== '/api/login' && !event.locals.owner)
		return Response.json({ message: 'Sign in first' }, { status: 401, headers: { 'cache-control': 'no-store' } });

	const res = await resolve(event);
	res.headers.set('x-content-type-options', 'nosniff');
	// "same-origin" and not "no-referrer", which would blank the Origin header on the consent form.
	res.headers.set('referrer-policy', 'same-origin');
	res.headers.set('x-frame-options', 'DENY');
	res.headers.set('permissions-policy', 'geolocation=(), microphone=()');
	if (!res.headers.has('cache-control')) res.headers.set('cache-control', 'no-store');
	return res;
};

/** Logs where it broke, never what was sent. */
export const handleError: HandleServerError = ({ kind, error, event }) => {
	if (kind !== 'unknown') return; // already written to be read
	console.error(event.request.method, event.route.id, error instanceof Error ? error.stack : 'unknown');
	return { message: 'Something went wrong' };
};
