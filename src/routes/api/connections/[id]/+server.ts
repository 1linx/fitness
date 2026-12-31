import type { RequestHandler } from './$types';
import { revokeGrant } from '#lib/server/oauth.ts';

export const DELETE: RequestHandler = ({ params }) => {
	revokeGrant(params.id);
	return Response.json({ ok: true });
};
