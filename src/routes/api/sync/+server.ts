import type { RequestHandler } from './$types';
import { UserError } from '#lib/server/errors.ts';
import { api } from '#lib/server/http.ts';
import { explain, opSchema } from '#lib/server/schemas.ts';
import { applyOnce } from '#lib/server/services/log.ts';
import type { Op } from '#lib/types.ts';

export const POST: RequestHandler = ({ request }) =>
	api(async () => {
		const parsed = opSchema.safeParse(await request.json().catch(() => null));
		if (!parsed.success) throw new UserError(explain(parsed.error));
		return applyOnce(parsed.data as Op);
	});
