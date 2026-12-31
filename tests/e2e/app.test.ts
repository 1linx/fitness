import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import type { State } from '../../src/lib/types.ts';
import { gpsPhoto, signIn } from './shared.ts';

test('installs, opens offline, and syncs a session and a meal photo once', async ({ page, context }) => {
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(e.message));
	page.on('console', (m) => /Content Security Policy/.test(m.text()) && errors.push(m.text()));

	await signIn(page);
	await expect(page.getByRole('heading', { name: 'Check-in' })).toBeVisible();
	await page.evaluate(() => navigator.serviceWorker.ready);

	const cdp = await context.newCDPSession(page);
	const installErrors = await cdp.send('Page.getInstallabilityErrors');
	expect(installErrors.installabilityErrors.filter((e) => e.errorId !== 'in-incognito')).toEqual([]);

	await page.reload();
	await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
	await context.setOffline(true);
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Check-in' })).toBeVisible();

	// A whole strength session, one tap a set.
	await page.goto('/session/strength_a');
	let taps = 0;
	for (let i = 0; i < 5; i++) {
		const log = page.getByTestId('log-set');
		await expect(log).toContainText('set 1 of');
		while ((await log.textContent())!.includes('Done')) {
			await log.click();
			taps++;
			await page.waitForTimeout(60);
		}
		await page.getByTestId('next').click();
		taps++;
	}
	await expect(page.getByRole('heading', { name: 'All done' })).toBeVisible();
	await page.getByTestId('finish').click();
	expect(taps + 1).toBeLessThan(25);

	// A meal with a photo.
	await page.getByRole('button', { name: 'Meal', exact: true }).click();
	await page.getByTestId('gallery').setInputFiles({ name: 'lunch.jpg', mimeType: 'image/jpeg', buffer: await gpsPhoto() });
	await page.getByPlaceholder('Half portion').fill('Offline curry');
	await page.getByRole('button', { name: 'Save meal' }).click();
	await expect(page.getByTestId('unsynced')).toContainText('3 not synced yet');

	// Still there after the app is closed and opened with no signal.
	await page.reload();
	await expect(page.getByTestId('unsynced')).toContainText('3 not synced yet');
	await page.getByRole('link', { name: 'See all' }).click();
	await expect(page.getByText('Offline curry')).toBeVisible();
	await expect(page.locator('img.photo')).toHaveJSProperty('complete', true);

	await context.setOffline(false);
	await expect(page.getByTestId('unsynced')).toBeHidden();
	const state = (): Promise<State> => page.evaluate(() => fetch('/api/state').then((r) => r.json()));
	const s = await state();
	expect(s.sessions.filter((x) => x.type === 'strength_a')).toHaveLength(1);
	expect(s.sessions.find((x) => x.type === 'strength_a')).toMatchObject({ status: 'done' });
	const meals = s.meals.filter((m) => m.description === 'Offline curry');
	expect(meals).toHaveLength(1);
	expect(meals[0].photo_ids).toHaveLength(1);

	// The stored photo has no location, and needs a login.
	const url = `/api/photos/${meals[0].photo_ids[0]}`;
	const photo = Buffer.from(await page.evaluate((u) => fetch(u).then((r) => r.arrayBuffer()).then((b) => [...new Uint8Array(b)]), url));
	const meta = await sharp(photo).metadata();
	expect(meta.exif).toBeUndefined();
	expect(Math.max(meta.width!, meta.height!)).toBe(1280);
	const stranger = await context.browser()!.newContext();
	expect((await stranger.request.get(url)).status()).toBe(401);
	await stranger.close();
	expect(errors).toEqual([]);
});

test('a lost reply does not make a duplicate', async ({ page }) => {
	await signIn(page);
	await expect(page.getByRole('heading', { name: 'Check-in' })).toBeVisible();
	// The server saves the drink but the phone never hears back.
	let lost = 0;
	await page.route('**/api/sync', async (route) => {
		if (lost++ === 0) {
			await route.fetch();
			return route.abort();
		}
		return route.continue();
	});
	await page.getByRole('button', { name: 'Drink', exact: true }).click();
	await page.getByRole('button', { name: /^Double measure/ }).click();
	await expect.poll(() => lost).toBeGreaterThan(0);
	// Chrome's Background Sync may retry before the app does. Either way it must land once.
	await page.evaluate(() => dispatchEvent(new Event('online')));
	await expect(page.getByTestId('unsynced')).toBeHidden();
	const s: State = await page.evaluate(() => fetch('/api/state').then((r) => r.json()));
	expect(s.drinks.filter((d) => d.name === 'Double measure')).toHaveLength(1);
});

test('every screen fits a phone and shows no errors', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(e.message));
	await signIn(page);
	await expect(page.getByRole('heading', { name: 'Check-in' })).toBeVisible();
	for (const [path, heading] of [['/progress', 'Progress'], ['/coach', 'Coach'], ['/settings', 'Settings'], ['/day/2026-12-01', 'Tue 1 Dec'], ['/session/test', 'Pull-ups']]) {
		await page.goto(path);
		await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
	}
	expect(errors).toEqual([]);
});
