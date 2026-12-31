import { localDate } from '#lib/dates.ts';
import { exportZip } from '#lib/server/export.ts';

export const GET = () =>
	new Response(exportZip(), {
		headers: {
			'content-type': 'application/zip',
			'content-disposition': `attachment; filename="fitness-${localDate()}.zip"`
		}
	});
