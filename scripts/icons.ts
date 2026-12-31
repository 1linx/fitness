// Draws the app icons: a pull-up bar with someone hanging from it. Run once: npm run icons
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';

const art = `<g fill="none" stroke="#f4f7f0" stroke-width="30" stroke-linecap="round" stroke-linejoin="round">
<path d="M116 150H396" stroke="#ff9a5c"/><path d="M196 150L222 262V330L204 414M316 150L290 262V330L308 414M222 262H290"/></g>
<path d="M222 262H290V330H222Z" fill="#f4f7f0"/><circle cx="256" cy="204" r="34" fill="#f4f7f0"/>`;
const svg = (radius: number, scale: number) =>
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="${radius}" fill="#1d5c46"/>
<g transform="translate(256 256) scale(${scale}) translate(-256 -275)">${art}</g></svg>`;

const out = new URL('../static/icons/', import.meta.url).pathname;
writeFileSync(`${out}icon.svg`, svg(112, 1));
for (const size of [192, 512]) {
	await sharp(Buffer.from(svg(112, 1))).resize(size).png().toFile(`${out}icon-${size}.png`);
	// Maskable icons get cropped to a circle, so the art stays inside the middle 80%.
	await sharp(Buffer.from(svg(0, 0.8))).resize(size).png().toFile(`${out}maskable-${size}.png`);
}
