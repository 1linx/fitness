import { Zip, ZipDeflate, ZipPassThrough } from 'fflate';
import { readPhoto } from './photos.ts';
import { db, now } from './db.ts';

// Named one by one, so passwords, tokens and connector clients can never slip in.
const TABLES = [
	'plan_versions', 'sessions', 'sets', 'meals', 'meal_photos', 'meal_estimates', 'api_usage',
	'drinks', 'daily', 'measurements', 'coach_notes', 'plan_proposals', 'settings'
];

/** Streams a zip, one photo in memory at a time. */
export function exportZip(): ReadableStream<Uint8Array> {
	const photos = (db().prepare('SELECT id FROM meal_photos WHERE deleted_at IS NULL').all() as { id: string }[]).map((r) => r.id);
	let zip: Zip;
	let first = true;
	return new ReadableStream<Uint8Array>({
		start(controller) {
			zip = new Zip((err, chunk, final) => {
				if (err) return controller.error(err);
				controller.enqueue(chunk);
				if (final) controller.close();
			});
		},
		async pull() {
			if (first) {
				first = false;
				const data = Object.fromEntries(TABLES.map((t) => [t, db().prepare(`SELECT * FROM ${t}`).all()]));
				const f = new ZipDeflate('fitness.json');
				zip.add(f);
				f.push(new TextEncoder().encode(JSON.stringify({ exported_at: now(), ...data }, null, 1)), true);
				return;
			}
			const id = photos.shift();
			if (!id) return zip.end();
			const data = await readPhoto(id, 'full').catch(() => null);
			if (!data) return this.pull!(undefined as never);
			const f = new ZipPassThrough(`photos/${id}.jpg`);
			zip.add(f);
			f.push(new Uint8Array(data), true);
		}
	});
}
