import type { RequestHandler } from './$types';
import { connections, resourceUrl } from '#lib/server/oauth.ts';

export const GET: RequestHandler = ({ url }) =>
	Response.json({ connector_url: resourceUrl(url.origin), connections: connections() });
