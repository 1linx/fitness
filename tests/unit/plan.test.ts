import { describe, expect, it } from 'vitest';
import seed from '#lib/server/plan-seed.json';
import { addDays, dateRange, drinkDate, instantFor, localDate, localTime, mondayOf } from '#lib/dates.ts';
import { diffPlan, ladderStep, lastTime, mergePatch, planWeek, plannedFor, prefill, progression, sessionSteps, weekProgress } from '#lib/plan.ts';
import type { Plan, Session, Variant } from '#lib/types.ts';
import { DEFAULTS } from '#lib/server/services/settings.ts';
import { planSchema } from '#lib/server/schemas.ts';
import { id } from './helpers.ts';

const plan = seed as unknown as Plan;
const strength = (local_date: string, slug: string, reps: number[], variant: Variant = 'main'): Session => ({
	id: id(), local_date, type: 'strength_a', status: 'done', duration_min: 30, effort_1_10: 7, notes: null,
	sets: reps.map((r, i) => ({ id: id(), exercise_slug: slug, variant, set_no: i + 1, reps: r, seconds: null, added_kg: null, reps_in_reserve: 2 }))
});

describe('weeks and dates', () => {
	it('has the right week at both ends of the plan', () => {
		expect(planWeek(plan, '2027-01-03')).toBe(0);
		expect(planWeek(plan, '2027-01-04')).toBe(1);
		expect(planWeek(plan, '2027-01-10')).toBe(1);
		expect(planWeek(plan, '2027-01-11')).toBe(2);
		expect(planWeek(plan, '2027-03-28')).toBe(12);
		expect(planWeek(plan, '2027-03-29')).toBeNull();
	});
	it('does not shift when the clocks change on 28 March 2027', () => {
		expect(localDate(new Date('2027-03-28T00:59:00Z'))).toBe('2027-03-28');
		expect(localDate(new Date('2027-03-28T22:59:00Z'))).toBe('2027-03-28');
		expect(localDate(new Date('2027-03-28T23:00:00Z'))).toBe('2027-03-29');
		expect(dateRange('2027-03-26', '2027-03-30')).toHaveLength(5);
		expect(mondayOf('2027-03-28')).toBe('2027-03-22');
		expect(addDays('2027-03-27', 2)).toBe('2027-03-29');
		expect(instantFor('2027-03-27', '12:00').toISOString()).toBe('2027-03-27T12:00:00.000Z');
		expect(instantFor('2027-03-29', '12:00').toISOString()).toBe('2027-03-29T11:00:00.000Z');
		expect(localTime('2027-03-29T11:00:00Z')).toBe('12:00');
	});
	it('counts a drink before 04:00 towards the night before', () => {
		expect(drinkDate(new Date('2027-01-09T00:30:00Z'))).toBe('2027-01-08');
		expect(drinkDate(new Date('2027-01-09T03:59:00Z'))).toBe('2027-01-08');
		expect(drinkDate(new Date('2027-01-09T04:00:00Z'))).toBe('2027-01-09');
		// 03:30 in British Summer Time
		expect(drinkDate(new Date('2027-04-10T02:30:00Z'))).toBe('2027-04-09');
	});
});

describe('plan', () => {
	const types = (d: string) => plannedFor(plan, d).map((i) => i.key);
	it('schedules each day, with the test either side', () => {
		expect(types('2027-01-01')).toEqual([]);
		expect(types('2027-01-02')).toEqual(['test']);
		expect(types('2027-01-03')).toEqual(['test']);
		expect(types('2027-01-04')).toEqual(['strength_a', 'walk']);
		expect(types('2027-01-06')).toEqual(['office_walk', 'walk']);
		expect(types('2027-03-25')).toEqual(['walk']); // week 12 has no strength B
		expect(types('2027-03-28')).toEqual(['test', 'long_walk', 'checkin']);
	});
	it('works out sets for each week', () => {
		const sets = (d: string) => sessionSteps(plan, 'strength_a', d).map((s) => s.sets);
		expect(sets('2027-01-04')).toEqual([2, 2, 2, 2, 2]);
		expect(sets('2027-01-11')).toEqual([3, 3, 3, 3, 3]);
		expect(sets('2027-03-01')).toEqual([4, 4, 3, 3, 3]);
	});
	it('reads the pull-up ladder from the best set', () => {
		const pull = plan.sessions.strength_a[0];
		const step = sessionSteps(plan, 'strength_a', '2027-01-04')[0];
		expect(ladderStep(plan, pull, { pull_up: 0 })).toMatch(/slow lowers/);
		expect(ladderStep(plan, pull, { pull_up: 2 })).toMatch(/^1 full rep/);
		expect(ladderStep(plan, plan.sessions.strength_b[0], { pull_up: 5 })).toMatch(/half/);
		expect(prefill(plan, step, 'main', 1, null, { pull_up: 6 })).toBe(3);
		expect(prefill(plan, step, 'main', 1, null, { pull_up: 10 })).toBe(7);
	});
	it('prefills from the same set last time', () => {
		const s = [strength('2027-01-04', 'press_up', [12, 10])];
		const step = sessionSteps(plan, 'strength_a', '2027-01-11')[1];
		const last = lastTime(s, 'press_up');
		expect(prefill(plan, step, 'main', 1, last, {})).toBe(12);
		expect(prefill(plan, step, 'main', 3, last, {})).toBe(10);
		expect(prefill(plan, step, 'harder', 1, last, {})).toBe(8);
	});
	it('suggests moving up only after two full sessions at the top', () => {
		const press = plan.sessions.strength_a[1];
		const a = strength('2027-01-04', 'press_up', [15, 15]);
		const b = strength('2027-01-11', 'press_up', [16, 15, 15]);
		expect(progression(press, [a], 'main')).toBeNull();
		expect(progression(press, [a, b], 'main')).toBe('harder');
		expect(progression(press, [a, b, strength('2027-01-18', 'press_up', [15, 14])], 'main')).toBeNull();
		expect(progression(press, [a, b], 'harder')).toBeNull();
	});
	it('treats the minimum week as met', () => {
		const days = dateRange('2027-01-04', '2027-01-10');
		const sessions = [{ local_date: days[0], type: 'strength_a' as const }, { local_date: days[1], type: 'climb' as const }];
		const daily = days.map((local_date) => ({ local_date, steps: 9000 }));
		expect(weekProgress(plan, DEFAULTS.targets, days[3], sessions, daily).minimum_met).toBe(true);
		expect(weekProgress(plan, DEFAULTS.targets, days[3], sessions, daily.slice(1)).minimum_met).toBe(false);
	});
	it('accepts the seed and describes a change', () => {
		expect(planSchema.safeParse(seed).success).toBe(true);
		const next = mergePatch(plan, { rest_seconds: { default: 90 }, schedule: { fri: ['climb'] } });
		expect(planSchema.safeParse(next).success).toBe(true);
		expect(diffPlan(plan, next)).toEqual([
			{ path: 'schedule › fri', from: 'walk', to: 'climb' },
			{ path: 'rest seconds › default', from: '75', to: '90' }
		]);
	});
});
