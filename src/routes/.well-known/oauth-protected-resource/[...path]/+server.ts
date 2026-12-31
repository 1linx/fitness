import type { RequestHandler } from './$types';
import { protectedResource } from '#lib/server/oauth.ts';

export const GET: RequestHandler = ({ url, params }) =>
	params.path && params.path !== 'mcp' ? new Response(null, { status: 404 }) : Response.json(protectedResource(url.origin));
