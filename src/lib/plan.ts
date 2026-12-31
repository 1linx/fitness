import { addDays, dateRange, diffDays, mondayOf, weekday } from './dates.ts';
import type { Daily, Exercise, Plan, Session, SessionType, SetRow, Targets, Variant, WeekSets } from './types.ts';

export type PlanItem = { key: string; type: SessionType | 'checkin'; label: string };

const LABELS: Record<string, PlanItem> = {
	strength_a: { key: 'strength_a', type: 'strength_a', label: 'Strength A' },
	strength_b: { key: 'strength_b', type: 'strength_b', label: 'Strength B' },
	climb: { key: 'climb', type: 'climb', label: 'Climb' },
	walk: { key: 'walk', type: 'walk', label: 'Walk' },
	office_walk: { key: 'office_walk', type: 'walk', label: 'Office walk' },
	long_walk: { key: 'long_walk', type: 'walk', label: 'Long walk' },
	checkin: { key: 'checkin', type: 'checkin', label: 'Weekly check-in' },
	test: { key: 'test', type: 'test', label: 'Baseline test' }
};

export const SESSION_LABELS: Record<SessionType, string> = {
	strength_a: 'Strength A',
	strength_b: 'Strength B',
	climb: 'Climb',
	walk: 'Walk',
	test: 'Baseline test',
	other: 'Other'
};

/** 1-based week, 0 before the plan starts, null once it has finished. */
export function planWeek(plan: Plan, date: string): number | null {
	const days = diffDays(plan.start_date, date);
	if (days < 0) return 0;
	const week = Math.floor(days / 7) + 1;
	return week > plan.weeks ? null : week;
}

export const weekRule = (plan: Plan, week: number | null): WeekSets | undefined =>
	week ? plan.sets_by_week.find((w) => w.weeks.includes(week)) : undefined;

export function plannedFor(plan: Plan, date: string): PlanItem[] {
	const week = planWeek(plan, date);
	// The baseline test sits on the weekend before week 1.
	if (week === 0) return diffDays(date, plan.start_date) <= 2 ? [LABELS.test] : [];
	if (week === null) return [];
	const allowed = weekRule(plan, week)?.strength_sessions;
	const day = weekday(date);
	const items = plan.schedule[day]
		.filter((k) => !allowed || !k.startsWith('strength_') || allowed.includes(k))
		.map((k) => LABELS[k] ?? { key: k, type: 'other' as const, label: k.replaceAll('_', ' ') });
	if (week === plan.weeks && (day === 'sat' || day === 'sun')) items.unshift(LABELS.test);
	return items;
}

const allExercises = (plan: Plan): Exercise[] => [...plan.sessions.strength_a, ...plan.sessions.strength_b];

export function titleCase(slug: string): string {
	const s = slug.replaceAll('_', ' ');
	return s[0].toUpperCase() + s.slice(1);
}

export const findExercise = (plan: Plan, slug: string): Exercise =>
	allExercises(plan).find((e) => e.slug === slug) ?? { slug, name: titleCase(slug) };

export const swapChoices = (plan: Plan) => allExercises(plan);

export type Step = { exercise: Exercise; sets: number; timed: boolean; cap?: number; test: boolean };

export function sessionSteps(plan: Plan, type: SessionType, date: string): Step[] {
	if (type === 'test')
		return plan.sessions.test.map((t) => ({
			exercise: { ...findExercise(plan, t.slug), per_side: t.per_side },
			sets: 1,
			timed: t.measure === 'seconds',
			cap: t.cap,
			test: true
		}));
	if (type !== 'strength_a' && type !== 'strength_b') return [];
	const rule = weekRule(plan, planWeek(plan, date));
	return plan.sessions[type].map((exercise, i) => ({
		exercise,
		sets: (i < 2 && rule?.first_two_exercises_sets) || rule?.sets || 2,
		timed: !!exercise.seconds,
		test: false
	}));
}

/** Best unaided set, falling back to another exercise on the same ladder. */
export function ladderBest(plan: Plan, ex: Exercise, bests: Record<string, number>): number | null {
	if (bests[ex.slug] != null) return bests[ex.slug];
	const peers = allExercises(plan).filter((e) => e.ladder && e.ladder === ex.ladder);
	const found = peers.map((e) => bests[e.slug]).filter((n) => n != null);
	return found.length ? Math.max(...found) : null;
}

export function ladderStep(plan: Plan, ex: Exercise, bests: Record<string, number>): string | null {
	if (!ex.ladder) return null;
	const best = ladderBest(plan, ex, bests);
	if (best === null) return 'Do the baseline test first, or start with slow lowers';
	return plan.ladders[ex.ladder]?.find((s) => best >= s.best[0] && (s.best[1] === null || best <= s.best[1]))?.do ?? null;
}

export type LastTime = { date: string; sets: SetRow[] } | null;

const byNewest = (a: Session, b: Session) => b.local_date.localeCompare(a.local_date);

function appearances(sessions: Session[], slug: string, skipId?: string): { date: string; sets: SetRow[] }[] {
	return [...sessions]
		.filter((s) => s.id !== skipId && s.type !== 'test')
		.sort(byNewest)
		.map((s) => ({
			date: s.local_date,
			sets: s.sets.filter((x) => x.exercise_slug === slug).sort((a, b) => a.set_no - b.set_no)
		}))
		.filter((s) => s.sets.length > 0);
}

export const lastTime = (sessions: Session[], slug: string, skipId?: string): LastTime =>
	appearances(sessions, slug, skipId)[0] ?? null;

/** What to show in the reps (or seconds) box before a set. */
export function prefill(
	plan: Plan,
	step: Step,
	variant: Variant,
	setNo: number,
	last: LastTime,
	bests: Record<string, number>
): number {
	const ex = step.exercise;
	const same = last?.sets.filter((s) => s.variant === variant) ?? [];
	const prev = same.find((s) => s.set_no === setNo) ?? same.at(-1);
	const value = step.timed ? prev?.seconds : prev?.reps;
	if (value != null && !step.test) return value;
	if (step.test) return bests[ex.slug] ?? (step.timed ? 30 : 5);
	if (ex.ladder) {
		const best = ladderBest(plan, ex, bests);
		if (best === null || best <= 3) return 1;
		return best <= 7 ? Math.max(1, Math.round(best / 2)) : best - 3;
	}
	return (step.timed ? ex.seconds?.[0] : ex.reps?.[0]) ?? 8;
}

const NEXT: Partial<Record<Variant, Variant>> = { easier: 'main', main: 'harder' };

/**
 * When every set reached the top of the range in the last two sessions running,
 * suggest the next version up. Al confirms it; nothing changes by itself.
 */
export function progression(ex: Exercise, sessions: Session[], current: Variant, skipId?: string): Variant | null {
	const top = ex.reps?.[1] ?? ex.seconds?.[1];
	const next = NEXT[current];
	if (!top || !next || (next === 'harder' && !ex.harder)) return null;
	const recent = appearances(sessions, ex.slug, skipId).slice(0, 2);
	const hit = (s: { sets: SetRow[] }) =>
		s.sets.length >= 2 && s.sets.every((x) => x.variant === current && ((ex.reps ? x.reps : x.seconds) ?? 0) >= top);
	return recent.length === 2 && recent.every(hit) ? next : null;
}

export type WeekProgress = {
	strength: { done: number; planned: number; min: number };
	climb: { done: number; planned: number; min: number };
	walk: { done: number; planned: number };
	minimum_met: boolean;
};

export const isStrength = (t: string) => t === 'strength_a' || t === 'strength_b';

export function weekProgress(
	plan: Plan,
	targets: Targets,
	anyDay: string,
	sessions: Pick<Session, 'local_date' | 'type'>[],
	daily: Pick<Daily, 'local_date' | 'steps'>[]
): WeekProgress {
	const monday = mondayOf(anyDay);
	const days = dateRange(monday, addDays(monday, 6));
	const inWeek = sessions.filter((s) => days.includes(s.local_date));
	const planned = days.map((d) => plannedFor(plan, d));
	const count = (f: (t: string) => boolean) => planned.flat().filter((i) => f(i.type)).length;
	const walked = days.filter(
		(d) =>
			inWeek.some((s) => s.local_date === d && s.type === 'walk') ||
			daily.some((x) => x.local_date === d && (x.steps ?? 0) >= targets.walk_steps)
	).length;
	const strength = inWeek.filter((s) => isStrength(s.type)).length;
	const climb = inWeek.filter((s) => s.type === 'climb').length;
	return {
		strength: { done: strength, planned: count(isStrength), min: targets.min_week_strength },
		climb: { done: climb, planned: count((t) => t === 'climb'), min: targets.min_week_climb },
		walk: { done: walked, planned: planned.filter((p) => p.some((i) => i.type === 'walk')).length },
		minimum_met: strength >= targets.min_week_strength && climb >= targets.min_week_climb && walked >= 7
	};
}

/** JSON Merge Patch (RFC 7396): null removes a key, arrays are replaced whole. */
export function mergePatch(target: unknown, patch: unknown): unknown {
	if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return patch;
	const out: Record<string, unknown> =
		target && typeof target === 'object' && !Array.isArray(target) ? { ...(target as object) } : {};
	for (const [k, v] of Object.entries(patch)) {
		if (k === '__proto__') continue;
		if (v === null) delete out[k];
		else out[k] = mergePatch(out[k], v);
	}
	return out;
}

export type Change = { path: string; from: string; to: string };

/** Lists what differs between two plans, for the Accept / Decline screen. */
export function diffPlan(a: unknown, b: unknown, path = ''): Change[] {
	if (JSON.stringify(a) === JSON.stringify(b)) return [];
	const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object';
	const flat = (x: unknown) => Array.isArray(x) && x.every((y) => !isObj(y));
	if (isObj(a) && isObj(b) && !flat(a) && !flat(b)) {
		const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
		return keys.flatMap((k) => diffPlan(a[k], b[k], path ? `${path} › ${k}` : k));
	}
	const show = (x: unknown) =>
		x === undefined ? 'nothing' : flat(x) ? (x as unknown[]).join(', ') : isObj(x) ? (String(x.name ?? '') || JSON.stringify(x)) : String(x);
	return [{ path: path.replaceAll('_', ' '), from: show(a), to: show(b) }];
}
