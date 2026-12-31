import { addDays, dateRange, localDate, mondayOf } from '../../dates.ts';
import { dayFood, mean, round1, weightAverage } from '../../food.ts';
import { isStrength, planWeek, plannedFor, weekProgress, weekRule } from '../../plan.ts';
import type { CoachNote, Daily, Drink, Estimate, Meal, Measurement, Session, SetRow, State } from '../../types.ts';
import { db } from '../db.ts';
import { instantStatus } from '../estimates.ts';
import { activePlan, listProposals } from './plans.ts';
import { getSettings } from './settings.ts';

const all = <T>(sql: string, ...args: unknown[]) => db().prepare(sql).all(...args) as T[];
const LIVE = 'deleted_at IS NULL AND local_date BETWEEN ? AND ?';

export function sessionsBetween(from: string, to: string): Session[] {
	const sets = Map.groupBy(
		all<SetRow & { session_id: string }>(
			`SELECT id, session_id, exercise_slug, variant, set_no, reps, seconds, added_kg, reps_in_reserve FROM sets
			 WHERE deleted_at IS NULL AND session_id IN (SELECT id FROM sessions WHERE ${LIVE}) ORDER BY rowid`,
			from,
			to
		),
		(s) => s.session_id
	);
	return all<Omit<Session, 'sets'>>(
		`SELECT id, local_date, type, status, duration_min, effort_1_10, notes FROM sessions WHERE ${LIVE}
		 ORDER BY local_date, created_at`,
		from,
		to
	).map((s) => ({ ...s, sets: (sets.get(s.id) ?? []).map(({ session_id: _, ...x }) => x) }));
}

type EstimateRow = Omit<Estimate, 'items'> & { meal_id: string; items_json: string };

function withDetails(meals: Omit<Meal, 'photo_ids' | 'estimate'>[]): Meal[] {
	const ids = JSON.stringify(meals.map((m) => m.id));
	const inIds = 'meal_id IN (SELECT value FROM json_each(?))';
	const photos = Map.groupBy(
		all<{ id: string; meal_id: string }>(
			`SELECT id, meal_id FROM meal_photos WHERE deleted_at IS NULL AND ${inIds} ORDER BY rowid`,
			ids
		),
		(p) => p.meal_id
	);
	const estimates = new Map(
		all<EstimateRow>(
			`SELECT meal_id, kcal_low, kcal_mid, kcal_high, protein_g, items_json, confidence, assumptions, source
			 FROM best_estimates WHERE ${inIds}`,
			ids
		).map(({ meal_id, items_json, ...e }) => [meal_id, { ...e, items: JSON.parse(items_json) } as Estimate])
	);
	return meals.map((m) => ({
		...m,
		photo_ids: (photos.get(m.id) ?? []).map((p) => p.id),
		estimate: estimates.get(m.id) ?? null
	}));
}

const MEAL = 'id, local_date, eaten_at, description, status';
export const mealsBetween = (from: string, to: string) =>
	withDetails(all(`SELECT ${MEAL} FROM meals WHERE ${LIVE} ORDER BY eaten_at`, from, to));

export const pendingMeals = (limit: number) =>
	withDetails(
		all(
			`SELECT ${MEAL} FROM meals WHERE deleted_at IS NULL AND status IN ('pending', 'auto_estimated')
			 ORDER BY eaten_at LIMIT ?`,
			limit
		)
	);
export const pendingCount = () =>
	(
		db()
			.prepare("SELECT COUNT(*) n FROM meals WHERE deleted_at IS NULL AND status IN ('pending', 'auto_estimated')")
			.get() as { n: number }
	).n;

export const drinksBetween = (from: string, to: string) =>
	all<Drink>(
		`SELECT id, local_date, drunk_at, name, ml, abv, units, kcal FROM drinks WHERE ${LIVE} ORDER BY drunk_at`,
		from,
		to
	);
export const dailyBetween = (from: string, to: string): Daily[] =>
	all<Omit<Daily, 'fully_logged'> & { fully_logged: number }>(
		`SELECT local_date, steps, sleep, energy, soreness, cigarettes, fully_logged, note FROM daily WHERE ${LIVE}
		 ORDER BY local_date`,
		from,
		to
	).map((d) => ({ ...d, fully_logged: !!d.fully_logged }));
export const measurementsBetween = (from: string, to: string) =>
	all<Measurement>(
		`SELECT id, local_date, kind, value FROM measurements WHERE ${LIVE} ORDER BY local_date, created_at`,
		from,
		to
	);
export const notes = (limit: number, kind?: string) =>
	all<CoachNote>(
		`SELECT id, body, kind, read_at, created_at FROM coach_notes WHERE deleted_at IS NULL AND kind LIKE ?
		 ORDER BY created_at DESC LIMIT ?`,
		kind ?? '%',
		limit
	);

/** Best set per exercise. Assisted ("easier") sets don't count, or slow lowers would read as pull-ups. */
export function bests(): Record<string, number> {
	const rows = all<{ slug: string; best: number }>(
		`SELECT s.exercise_slug slug, MAX(COALESCE(s.reps, s.seconds)) best FROM sets s
		 JOIN sessions x ON x.id = s.session_id AND x.deleted_at IS NULL
		 WHERE s.deleted_at IS NULL AND s.variant != 'easier' AND COALESCE(s.reps, s.seconds) IS NOT NULL
		 GROUP BY s.exercise_slug`
	);
	return Object.fromEntries(rows.map((r) => [r.slug, r.best]));
}

/** Enough history for a whole 12-week plan to be usable offline. */
const STATE_DAYS = 100;
const FAR = '9999-12-31';

export function getState(): State {
	const from = addDays(localDate(), -STATE_DAYS);
	return {
		plan: activePlan(),
		settings: getSettings(),
		sessions: sessionsBetween(from, FAR),
		meals: mealsBetween(from, FAR),
		drinks: drinksBetween(from, FAR),
		daily: dailyBetween(from, FAR),
		measurements: measurementsBetween(from, FAR),
		notes: notes(50),
		proposals: listProposals(),
		bests: bests(),
		instant: instantStatus()
	};
}

export function getDay(date: string) {
	const plan = activePlan(date);
	const meals = mealsBetween(date, date);
	const drinks = drinksBetween(date, date);
	const daily = dailyBetween(date, date);
	return {
		date,
		planned: plannedFor(plan, date).map((i) => i.key),
		sessions: sessionsBetween(date, date),
		meals,
		drinks,
		daily: daily[0] ?? null,
		measurements: measurementsBetween(date, date),
		food: dayFood(date, meals, drinks, daily)
	};
}

export function getSummary(from: string, to: string) {
	const { targets } = getSettings();
	const sessions = sessionsBetween(from, to);
	const meals = mealsBetween(from, to);
	const drinks = drinksBetween(from, to);
	const daily = dailyBetween(from, to);
	const weights = measurementsBetween(from, to).filter((m) => m.kind === 'weight_kg');
	const waists = measurementsBetween(from, to).filter((m) => m.kind === 'waist_cm');
	const days = dateRange(from, to).map((date) => {
		const food = dayFood(date, meals, drinks, daily);
		const d = daily.find((x) => x.local_date === date);
		return {
			date,
			planned: plannedFor(activePlan(date), date)
				.filter((i) => i.type !== 'checkin')
				.map((i) => i.key),
			sessions: sessions.filter((s) => s.local_date === date).map((s) => s.type),
			steps: d?.steps ?? null,
			fully_logged: food.counts,
			kcal_logged: food.kcal,
			protein_g_logged: food.protein_g,
			alcohol_units: food.units,
			weight_kg: weights.findLast((m) => m.local_date === date)?.value ?? null,
			sleep_1_5: d?.sleep ?? null,
			energy_1_5: d?.energy ?? null,
			soreness_1_5: d?.soreness ?? null,
			note: d?.note ?? null
		};
	});
	const full = days.filter((d) => d.fully_logged);
	const known = (key: 'steps' | 'sleep_1_5' | 'energy_1_5' | 'soreness_1_5') =>
		round1(mean(days.flatMap((d) => (d[key] === null ? [] : [d[key]]))));
	const planned = (f: (t: string) => boolean) =>
		dateRange(from, to).flatMap((d) => plannedFor(activePlan(d), d)).filter((i) => f(i.type)).length;
	return {
		from,
		to,
		totals: {
			strength_done: sessions.filter((s) => isStrength(s.type)).length,
			strength_planned: planned(isStrength),
			climbs_done: sessions.filter((s) => s.type === 'climb').length,
			climbs_planned: planned((t) => t === 'climb'),
			days_walked: days.filter((d) => d.sessions.includes('walk') || (d.steps ?? 0) >= targets.walk_steps).length,
			avg_steps: known('steps'),
			alcohol_units: round1(days.reduce((n, d) => n + d.alcohol_units, 0)),
			avg_kcal_fully_logged_days: Math.round(mean(full.map((d) => d.kcal_logged)) ?? NaN) || null,
			avg_protein_g_fully_logged_days: Math.round(mean(full.map((d) => d.protein_g_logged)) ?? NaN) || null,
			fully_logged_days: full.length,
			avg_weight_kg: round1(mean(weights.map((m) => m.value))),
			latest_waist_cm: waists.at(-1)?.value ?? null,
			avg_sleep_1_5: known('sleep_1_5'),
			avg_energy_1_5: known('energy_1_5'),
			avg_soreness_1_5: known('soreness_1_5')
		},
		days,
		// Missing data, not low-calorie days.
		days_not_fully_logged: days.filter((d) => !d.fully_logged).map((d) => d.date)
	};
}

export function currentWeek(today = localDate()) {
	const plan = activePlan(today);
	const week = planWeek(plan, today);
	const monday = mondayOf(today);
	const sunday = addDays(monday, 6);
	return {
		status: week === 0 ? 'not_started' : week === null ? 'finished' : 'running',
		week_number: week || null,
		weeks_total: plan.weeks,
		start_date: plan.start_date,
		focus: weekRule(plan, week)?.focus ?? null,
		progress: weekProgress(plan, getSettings().targets, today, sessionsBetween(monday, sunday), dailyBetween(monday, sunday))
	};
}

export function getOverview() {
	const today = localDate();
	const { targets, variants, track_cigarettes } = getSettings();
	const from = addDays(today, -6);
	const summary = getSummary(from, today);
	const avg = weightAverage(today, addDays(today, -7), measurementsBetween(from, today));
	const strip = (n: CoachNote) => ({ date: n.created_at.slice(0, 10), kind: n.kind, body: n.body });
	return {
		today,
		time_zone: 'Europe/London',
		profile: { name: 'Al', height_cm: targets.height_cm, exercise_versions_in_use: variants, track_cigarettes },
		targets,
		current_week: currentWeek(today),
		weight_7_day_avg_kg: avg.kg,
		weight_readings_last_7_days: avg.readings,
		last_7_days: summary,
		pending_meal_count: pendingCount(),
		pending_plan_proposals: listProposals().filter((p) => p.status === 'pending').length,
		latest_coach_notes: notes(5).map(strip),
		context_notes: notes(10, 'context').map(strip)
	};
}

export function trainingHistory(slug: string | undefined, from: string, to: string) {
	const sessions = sessionsBetween(from, to)
		.map((s) => ({ ...s, sets: slug ? s.sets.filter((x) => x.exercise_slug === slug) : s.sets }))
		.filter((s) => s.sets.length || !slug);
	return {
		from,
		to,
		best_set_all_time: slug ? { [slug]: bests()[slug] ?? null } : bests(),
		sessions: sessions.map((s) => ({
			date: s.local_date,
			type: s.type,
			status: s.status,
			duration_min: s.duration_min,
			effort_1_10: s.effort_1_10,
			notes: s.notes,
			sets: s.sets.map(({ id: _, ...x }) => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== null)))
		}))
	};
}

export function getProgress(weeks: number) {
	const today = localDate();
	const { targets } = getSettings();
	const from = addDays(mondayOf(today), -7 * (weeks - 1));
	const weights = measurementsBetween(addDays(from, -6), today);
	const sessions = sessionsBetween(from, today);
	const daily = dailyBetween(from, today);
	const best = (slug: string) =>
		sessions.flatMap((s) => {
			const reps = s.sets.filter((x) => x.exercise_slug === slug && x.variant !== 'easier').map((x) => x.reps ?? 0);
			return reps.length ? [{ date: s.local_date, value: Math.max(...reps) }] : [];
		});
	const weekly = Array.from({ length: weeks }, (_, i) => addDays(from, i * 7)).map((monday) => {
		const end = addDays(monday, 6);
		const t = getSummary(monday, end < today ? end : today).totals;
		return {
			week: monday,
			...weekProgress(activePlan(monday), targets, monday, sessions, daily),
			units: t.alcohol_units ?? 0,
			protein_g: t.avg_protein_g_fully_logged_days,
			kcal: t.avg_kcal_fully_logged_days,
			full_days: t.fully_logged_days
		};
	});
	const byDay = new Map<string, number>();
	for (const m of weights) if (m.kind === 'weight_kg' && m.local_date >= from) byDay.set(m.local_date, m.value);
	const points = [...byDay].map(([date, value]) => ({ date, value }));
	return {
		weight: points.map((p) => ({ ...p, average: weightAverage(p.date, addDays(p.date, -7), weights).kg })),
		waist: weights.filter((m) => m.kind === 'waist_cm' && m.local_date >= from).map((m) => ({ date: m.local_date, value: m.value })),
		pull_ups: best('pull_up'),
		press_ups: best('press_up'),
		steps: daily.filter((d) => d.steps !== null).map((d) => ({ date: d.local_date, value: d.steps! })),
		weekly,
		targets
	};
}
export type Progress = ReturnType<typeof getProgress>;
