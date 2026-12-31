import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { config } from './config.ts';
import { db, now } from './db.ts';
import { UserError } from './errors.ts';
import { queueEstimate } from './estimates.ts';

// Memory is tight on the server: one image at a time, nothing cached.
sharp.cache(false);
sharp.concurrency(1);

/** base64 of this is about 107,000 characters, inside the 150,000 cap on a tool result. */
export const COACH_MAX_BYTES = 80_000;
const UUID = /^[0-9a-f-]{36}$/;

function file(id: string, kind: 'full' | 'coach') {
	if (!UUID.test(id)) throw new UserError('Not a photo id', 404);
	return join(config.photoDir, kind === 'full' ? `${id}.jpg` : `${id}.coach.jpg`);
}

const open = (input: Buffer) => sharp(input, { limitInputPixels: 50_000_000, failOn: 'error' });

async function coachSize(full: Buffer): Promise<Buffer> {
	for (const [edge, quality] of [[1024, 72], [896, 62], [768, 55], [640, 48], [480, 40], [320, 35]]) {
		const out = await open(full)
			.resize(edge, edge, { fit: 'inside', withoutEnlargement: true })
			.jpeg({ quality, mozjpeg: true })
			.toBuffer();
		if (out.length <= COACH_MAX_BYTES) return out;
	}
	throw new UserError('That photo could not be made small enough');
}

async function put(path: string, data: Buffer) {
	await writeFile(`${path}.tmp`, data, { mode: 0o600 });
	await rename(`${path}.tmp`, path);
}

/** Re-encodes from pixels, which drops EXIF, GPS and anything else hidden in the file. */
export async function savePhoto(id: string, mealId: string, input: Buffer): Promise<{ duplicate: boolean }> {
	const full = file(id, 'full');
	const known = () => db().prepare('SELECT 1 FROM meal_photos WHERE id = ?').get(id);
	if (known()) return { duplicate: true };
	const meal = db().prepare('SELECT deleted_at FROM meals WHERE id = ?').get(mealId) as { deleted_at: string | null } | undefined;
	if (!meal) throw new UserError('The meal for this photo has not arrived yet', 409);
	if (meal.deleted_at) return { duplicate: true };

	let data: Buffer, info: { width: number; height: number };
	try {
		({ data, info } = await open(input)
			.rotate()
			.resize(1280, 1280, { fit: 'inside', withoutEnlargement: true })
			.jpeg({ quality: 80 })
			.toBuffer({ resolveWithObject: true }));
	} catch {
		throw new UserError('That file is not a photo this app can read');
	}
	const small = await coachSize(data);
	mkdirSync(config.photoDir, { recursive: true, mode: 0o700 });
	await put(full, data);
	await put(file(id, 'coach'), small);
	const at = now();
	const added = db()
		.prepare(
			`INSERT OR IGNORE INTO meal_photos (id, meal_id, path, width, height, bytes, created_at, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
		)
		.run(id, mealId, `${id}.jpg`, info.width, info.height, data.length, at, at).changes;
	queueEstimate(mealId);
	return { duplicate: !added };
}

export async function readPhoto(id: string, kind: 'full' | 'coach'): Promise<Buffer> {
	const row = db().prepare('SELECT 1 FROM meal_photos WHERE id = ? AND deleted_at IS NULL').get(id);
	const path = file(id, kind);
	if (!row || !existsSync(path)) throw new UserError('There is no photo with that id', 404);
	return readFile(path);
}

export function removePhotoFiles(id: string) {
	for (const kind of ['full', 'coach'] as const) rmSync(file(id, kind), { force: true });
}
