import type { Page } from '@playwright/test';
import sharp from 'sharp';

export async function signIn(page: Page, path = '/') {
	await page.goto(path);
	await page.waitForURL(/\/login/);
	await page.getByLabel('Password').fill('correct horse battery');
	await page.getByRole('button', { name: 'Sign in' }).click();
}

export const gpsPhoto = () =>
	sharp({ create: { width: 2000, height: 1500, channels: 3, background: '#b0703c' } })
		.withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '55/1 57/1 0/1', GPSLongitudeRef: 'W', GPSLongitude: '3/1 11/1 0/1' } })
		.jpeg()
		.toBuffer();
