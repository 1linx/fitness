import { expect, it } from 'vitest';
import sharp from 'sharp';
import { COACH_MAX_BYTES, readPhoto, savePhoto } from '#lib/server/photos.ts';
import { instantStatus, queueEstimate, setCaller } from '#lib/server/estimates.ts';
import { exportZip } from '#lib/server/export.ts';
import { id, meal, run } from './helpers.ts';
import { strFromU8, unzipSync } from 'fflate';

const noise = (w: number, h: number) =>
	sharp(Buffer.from(Uint8Array.from({ length: w * h * 3 }, () => Math.random() * 256)), { raw: { width: w, height: h, channels: 3 } });

it('strips location data, resizes, and keeps the coach copy small', async () => {
	const input = await noise(2400, 1800)
		.withExif({ IFD0: { Make: 'Pixel' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '55/1 57/1 0/1', GPSLongitudeRef: 'W', GPSLongitude: '3/1 11/1 0/1' } })
		.jpeg()
		.toBuffer();
	expect((await sharp(input).metadata()).exif).toBeDefined();
	const [m, p] = [meal(), id()];
	expect(await savePhoto(p, m, input)).toEqual({ duplicate: false });
	expect(await savePhoto(p, m, input)).toEqual({ duplicate: true });
	const full = await readPhoto(p, 'full');
	const meta = await sharp(full).metadata();
	expect(meta).toMatchObject({ width: 1280, height: 960, format: 'jpeg' });
	expect(meta.exif).toBeUndefined();
	expect(full.includes('Pixel')).toBe(false);
	// Random noise is the hardest case there is to compress.
	expect((await readPhoto(p, 'coach')).length).toBeLessThanOrEqual(COACH_MAX_BYTES);

	const zip = unzipSync(new Uint8Array(await new Response(exportZip()).arrayBuffer()));
	expect(Object.keys(zip)).toEqual(['fitness.json', `photos/${p}.jpg`]);
	const json = strFromU8(zip['fitness.json']);
	expect(JSON.parse(json).meals).toHaveLength(1);
	expect(json).not.toMatch(/auth_|password|token_hash/);

	run({ kind: 'entry.delete', data: { table: 'meal_photos', id: p } });
	await expect(readPhoto(p, 'full')).rejects.toThrow(/no photo/);
});
it('refuses files that are not photos, and photos with no meal', async () => {
	await expect(savePhoto(id(), meal(), Buffer.from('<svg/>nope'))).rejects.toThrow(/not a photo/);
	await expect(savePhoto(id(), id(), Buffer.from('x'))).rejects.toThrow(/not arrived/);
	await expect(readPhoto('../../etc/passwd', 'full')).rejects.toThrow();
});
it('never calls the API without a key', () => {
	let called = false;
	setCaller(async () => ((called = true), {} as never));
	queueEstimate(meal());
	expect(called).toBe(false);
	expect(instantStatus()).toMatchObject({ available: false, month_usd: 0 });
});
