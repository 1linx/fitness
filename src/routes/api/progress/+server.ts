import type { RequestHandler } from './$types';
import { getProgress } from '#lib/server/services/read.ts';

export const GET: RequestHandler = ({ url }) => {
	const weeks = Number(url.searchParams.get('weeks'));
	return Response.json(getProgress([4, 12, 26].includes(weeks) ? weeks : 12));
};
