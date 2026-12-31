import { describe, expect, it } from 'vitest';
import { overlay } from '#lib/client/sync.ts';
import { db } from '#lib/server/db.ts';
import { opSchema } from '#lib/server/schemas.ts';
import { addEstimate, applyOnce } from '#lib/server/services/log.ts';
import { decide, activePlan, listProposals, propose } from '#lib/server/services/plans.ts';
import { getState, getSummary, mealsBetween, sessionsBetween } from '#lib/server/services/read.ts';
import type { Op, Session } from '#lib/types.ts';
import { id, meal, mine, op, run } from './helpers.ts';

const get = (mealId: string) => mealsBetween('2000-01-01', '2100-01-01').find((m) => m.id === mealId)!;
const est = (meal_id: string, source: 'auto' | 'coach', kcal: number) =>
	addEstimate({ id: id(), meal_id, source, kcal_low: kcal - 100, kcal_mid: kcal, kcal_high: kcal + 100, protein_g: 30 });

describe('writes', () => {
	it('applies the same write once, however often it is sent', () => {
		const o = op({ kind: 'drink.save', data: { id: id(), local_date: '2027-01-05', drunk_at: '2027-01-05T20:00:00.000Z', name: 'Pint', ml: 568, abv: 4, kcal: 182 } });
		expect([applyOnce(o), applyOnce(o), applyOnce(o)].map((r) => r.duplicate)).toEqual([false, true, true]);
		expect(getState().drinks).toHaveLength(1);
		expect(getState().drinks[0].units).toBe(2.27);
	});
	it('replaces the sets of a session saved again', () => {
		const set = (n: number) => ({ id: id(), exercise_slug: 'press_up', variant: 'main' as const, set_no: n, reps: 10, seconds: null, added_kg: null, reps_in_reserve: null });
		const s: Session = { id: id(), local_date: '2027-01-04', type: 'strength_a', status: 'partial', duration_min: null, effort_1_10: null, notes: null, sets: [set(1), set(2)] };
		run({ kind: 'session.save', data: s });
		run({ kind: 'session.save', data: { ...s, status: 'done', sets: [{ ...s.sets[0], reps: 12 }, set(2)] } });
		const [saved] = sessionsBetween('2027-01-04', '2027-01-04');
		expect(saved.status).toBe('done');
		expect(saved.sets.map((x) => x.reps)).toEqual([12, 10]);
		expect(getState().bests.press_up).toBe(12);
	});
	it('merges parts of a day, and deletes softly', () => {
		run({ kind: 'daily.save', data: { local_date: '2027-01-05', steps: 8000 } });
		run({ kind: 'daily.save', data: { local_date: '2027-01-05', sleep: 4, energy: 3 } });
		expect(getState().daily[0]).toMatchObject({ steps: 8000, sleep: 4, energy: 3, fully_logged: false });
		const m = meal();
		run({ kind: 'entry.delete', data: { table: 'meals', id: m } });
		expect(get(m)).toBeUndefined();
		expect(db().prepare('SELECT deleted_at FROM meals WHERE id = ?').get(m)).toHaveProperty('deleted_at', expect.any(String));
	});
	it('refuses bad input', () => {
		const bad = (kind: string, data: unknown) => expect(opSchema.safeParse({ id: id(), kind, data }).success).toBe(false);
		bad('daily.save', { local_date: '2027-02-30' });
		bad('measurement.save', { id: id(), local_date: '2027-01-01', kind: 'weight_kg', value: 7 });
		bad('entry.delete', { table: 'auth_owner', id: id() });
		bad('settings.save', { targets: { kcal: 'x' } });
	});
	it('shows on the phone what the server will store', () => {
		const before = getState();
		const mealId = id();
		const ops = [
			op({ kind: 'meal.save', data: { id: mealId, local_date: '2027-01-06', eaten_at: '2027-01-06T12:00:00.000Z', description: 'Soup', photos_expected: 0 } }),
			op({ kind: 'estimate.save', data: { id: id(), meal_id: mealId, kcal_low: 200, kcal_mid: 250, kcal_high: 300, protein_g: 9 } }),
			op({ kind: 'daily.save', data: { local_date: '2027-01-06', fully_logged: true } }),
			op({ kind: 'measurement.save', data: { id: id(), local_date: '2027-01-06', kind: 'weight_kg', value: 70.2 } })
		];
		const shown = overlay(before, ops.map((o, seq) => ({ key: o.id, seq, added: 0, tries: 0, type: 'op' as const, op: o as Op })));
		ops.forEach((o) => applyOnce(o));
		const stored = getState();
		expect(shown.meals.find((m) => m.id === mealId)).toEqual(stored.meals.find((m) => m.id === mealId));
		expect(shown.daily).toEqual(stored.daily);
		expect(shown.measurements).toEqual(stored.measurements);
	});
});

describe('estimates', () => {
	it('puts user over coach over auto, and keeps the history', () => {
		const m = meal();
		expect(get(m).status).toBe('pending');
		est(m, 'auto', 400);
		expect(get(m)).toMatchObject({ status: 'auto_estimated', estimate: { source: 'auto', kcal_mid: 400 } });
		est(m, 'coach', 500);
		est(m, 'coach', 520);
		expect(get(m)).toMatchObject({ status: 'estimated', estimate: { source: 'coach', kcal_mid: 520 } });
		mine(m, 640);
		expect(get(m)).toMatchObject({ status: 'confirmed', estimate: { source: 'user', kcal_mid: 640 } });
		expect(() => est(m, 'coach', 100)).toThrow(/his own numbers/);
		expect(() => est(m, 'auto', 100)).toThrow(/his own numbers/);
		expect(get(m).estimate?.kcal_mid).toBe(640);
		expect(db().prepare('SELECT COUNT(*) n FROM meal_estimates WHERE meal_id = ?').get(m)).toEqual({ n: 4 });
	});
	it('copies the estimate when a meal is repeated', () => {
		const first = meal({ description: 'Porridge' });
		est(first, 'coach', 350);
		const again = meal({ description: 'Porridge', copy_from: first });
		expect(get(again)).toMatchObject({ status: 'estimated', estimate: { kcal_mid: 350, source: 'coach' } });
	});
	it('never counts an incomplete day as a low-calorie one', () => {
		const on = (local_date: string) => meal({ local_date, eaten_at: `${local_date}T12:00:00.000Z` });
		mine(on('2027-02-01'), 2400); // marked complete
		run({ kind: 'daily.save', data: { local_date: '2027-02-01', fully_logged: true } });
		mine(on('2027-02-02'), 300); // not marked
		on('2027-02-03'); // marked, but the meal has no estimate yet
		run({ kind: 'daily.save', data: { local_date: '2027-02-03', fully_logged: true } });
		const s = getSummary('2027-02-01', '2027-02-03');
		expect(s.totals.avg_kcal_fully_logged_days).toBe(2400);
		expect(s.days_not_fully_logged).toEqual(['2027-02-02', '2027-02-03']);
	});
});

describe('plan proposals', () => {
	it('change nothing until accepted', () => {
		const [a, b] = [id(), id()];
		propose(a, { rest_seconds: { default: 90 } }, 'More rest');
		propose(b, { target_reps_in_reserve: 3 }, 'Easier');
		expect(activePlan().rest_seconds.default).toBe(75);
		decide(b, false);
		decide(a, true);
		decide(a, true);
		expect(activePlan().rest_seconds.default).toBe(90);
		expect(activePlan().target_reps_in_reserve).toBe(2);
		expect(activePlan('2027-01-20').rest_seconds.default).toBe(90);
		expect(listProposals().map((p) => p.status).sort()).toEqual(['accepted', 'declined']);
		expect(() => propose(id(), { weeks: 20 }, 'x')).toThrow(/invalid plan/);
		expect(() => propose(id(), { nonsense: 1 }, 'x')).toThrow(/invalid plan/);
	});
});
