import { requireBearerAuth } from '@modelcontextprotocol/server';
import type { RequestHandler } from './$types';
import { mcp } from '#lib/server/mcp.ts';
import { resourceMetadataUrl, resourceUrl, verifyAccessToken } from '#lib/server/oauth.ts';

const handler: RequestHandler = async ({ request, url }) => {
	const resource_metadata = resourceMetadataUrl(url.origin);
	if (!request.headers.has('authorization'))
		return Response.json(
			{ error: 'invalid_token', error_description: 'Sign in first' },
			{ status: 401, headers: { 'www-authenticate': `Bearer resource_metadata="${resource_metadata}"` } }
		);
	const auth = await requireBearerAuth({
		verifier: { verifyAccessToken: (t) => verifyAccessToken(t, url.origin) },
		resourceMetadataUrl: resource_metadata,
		expectedResource: new URL(resourceUrl(url.origin))
	})(request);
	return auth instanceof Response ? auth : mcp.fetch(request, { authInfo: auth });
};

export const GET = handler;
export const POST = handler;
export const DELETE = handler;
