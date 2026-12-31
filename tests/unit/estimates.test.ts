import type Anthropic from '@anthropic-ai/sdk';
import { beforeEach, describe, expect, it } from 'vitest';
import sharp from 'sharp';

process.env.ANTHROPIC_API_KEY = 'test-key-not-real';
const { db } = await import('#lib/server/db.ts');
const { estimatesIdle, instantStatus, monthSpend, setCaller } = await import('#lib/server/estimates.ts');
const { mealsBetween } = await import('#lib/server/services/read.ts');
const { addEstimate } = await import('#lib/server/services/log.ts');
const { savePhoto } = await import('#lib/server/photos.ts');
const { saveSettings } = await import('#lib/server/services/settings.ts');
const { id, meal, mine } = await import('./helpers.ts');

const good = { is_food: true, kcal_low: 400, kcal_mid: 500, kcal_high: 650, protein_g: 22, items: [{ name: 'Toast', kcal: 200, protein_g: 6 }], confidence: 'medium', assumptions: 'Two slices' };
const answer = (body: unknown, stop_reason = 'end_turn') =>
	({ content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text: JSON.stringify(body) }], stop_reason, usage: { input_tokens: 2000, output_tokens: 300 } }) as unknown as Anthropic.Message;
const get = (m: string) => mealsBetween('2000-01-01', '2100-01-01').find((x) => x.id === m)!;
let calls: Anthropic.MessageCreateParamsNonStreaming[] = [];

beforeEach(() => {
	calls = [];
	db().prepare('DELETE FROM api_usage').run();
	saveSettings({ instant_estimates: true });
	setCaller(async (p) => (calls.push(p), answer(good)));
});

describe('instant estimates', () => {
	it('does nothing while switched off', async () => {
		saveSettings({ instant_estimates: false });
		const m = meal();
		await estimatesIdle();
		expect(calls).toHaveLength(0);
		expect(get(m).status).toBe('pending');
	});
	it('gives a quick estimate that coach and then Al replace', async () => {
		const m = meal();
		await estimatesIdle();
		expect(get(m)).toMatchObject({ status: 'auto_estimated', estimate: { source: 'auto', kcal_mid: 500 } });
		addEstimate({ id: id(), meal_id: m, source: 'coach', kcal_low: 500, kcal_mid: 600, kcal_high: 700, protein_g: 25 });
		expect(get(m).estimate).toMatchObject({ source: 'coach', kcal_mid: 600 });
		mine(m, 555);
		expect(get(m).estimate).toMatchObject({ source: 'user', kcal_mid: 555 });
	});
	it('waits for every photo and sends only the meal', async () => {
		const m = meal({ photos_expected: 2, description: 'Curry' });
		const jpg = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: '#a63' } }).jpeg().toBuffer();
		await savePhoto(id(), m, jpg);
		await estimatesIdle();
		expect(calls).toHaveLength(0);
		await savePhoto(id(), m, jpg);
		await estimatesIdle();
		expect(calls).toHaveLength(1);
		const content = calls[0].messages[0].content as Anthropic.ContentBlockParam[];
		expect(content.map((c) => c.type)).toEqual(['image', 'image', 'text']);
		expect(calls[0].model).toBe('claude-haiku-5-5');
		expect(JSON.stringify(calls[0])).not.toMatch(/weight|70\.2|units/);
	});
	it('leaves the meal pending on a failure, a refusal or nonsense', async () => {
		const replies: (() => Promise<Anthropic.Message>)[] = [
			async () => { throw new Error('down'); },
			async () => answer(good, 'refusal'),
			async () => answer({ ...good, kcal_mid: 99_999 }),
			async () => answer({ ...good, is_food: false })
		];
		for (const r of replies) {
			setCaller(r);
			const m = meal();
			await estimatesIdle();
			expect(get(m)).toMatchObject({ status: 'pending', estimate: null });
		}
	});
	it('stops at the monthly cap', async () => {
		db().prepare("INSERT INTO api_usage VALUES (?, ?, NULL, 'x', 0, 0, 1.9999, 'ok')").run(id(), new Date().toISOString());
		const m = meal();
		await estimatesIdle();
		expect(calls).toHaveLength(0);
		expect(get(m).status).toBe('pending');
	});
	it('records the cost', async () => {
		meal();
		await estimatesIdle();
		expect(monthSpend()).toBeCloseTo((2000 * 0.1 + 300 * 0.5) / 1e6, 9);
		expect(instantStatus().available).toBe(true);
	});
	it('keeps numbers Al saves while a call is running', async () => {
		let release = () => {};
		setCaller(() => new Promise((r) => (release = () => r(answer(good)))));
		const m = meal();
		await new Promise((r) => setTimeout(r, 50));
		mine(m, 700);
		release();
		await estimatesIdle();
		expect(get(m).estimate).toMatchObject({ source: 'user', kcal_mid: 700 });
		expect(db().prepare('SELECT COUNT(*) n FROM meal_estimates WHERE meal_id = ?').get(m)).toEqual({ n: 1 });
	});
});
