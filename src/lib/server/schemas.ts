import { z } from 'zod';
import { isDate } from '../dates.ts';

export const date = z.string().refine(isDate, 'Use a real date as YYYY-MM-DD');
const instant = z.iso.datetime({ offset: true }).transform((s) => new Date(s).toISOString());
const uuid = z.uuid();
const int = (min: number, max: number) => z.number().int().min(min).max(max);
const text = (max: number) => z.string().trim().max(max);
export const variant = z.enum(['easier', 'main', 'harder']);
export const sessionType = z.enum(['strength_a', 'strength_b', 'climb', 'walk', 'test', 'other']);
const slug = z.string().regex(/^[a-z0-9_]{1,40}$/);

const set = z.object({
	id: uuid,
	exercise_slug: slug,
	variant,
	set_no: int(1, 30),
	reps: int(0, 1000).nullable(),
	seconds: int(0, 7200).nullable(),
	added_kg: z.number().min(0).max(200).nullable(),
	reps_in_reserve: int(0, 4).nullable()
});

export const session = z.object({
	id: uuid,
	local_date: date,
	type: sessionType,
	status: z.enum(['partial', 'done']),
	duration_min: int(0, 1440).nullable(),
	effort_1_10: int(1, 10).nullable(),
	notes: text(2000).nullable(),
	sets: z.array(set).max(200)
});

export const kcal = z.number().min(0).max(10_000).transform(Math.round);
export const grams = z.number().min(0).max(1000);
export const ordered = (e: { kcal_low: number; kcal_mid: number; kcal_high: number }) =>
	e.kcal_low <= e.kcal_mid && e.kcal_mid <= e.kcal_high;
export const estimateItems = z
	.array(
		z.object({
			name: z.string().max(200),
			kcal: z.number().min(0).max(10_000).optional(),
			protein_g: z.number().min(0).max(1000).optional()
		})
	)
	.max(40);

const meal = z.object({
	id: uuid,
	local_date: date,
	eaten_at: instant,
	description: text(2000).nullable(),
	photos_expected: int(0, 10),
	copy_from: uuid.optional()
});
const estimate = z
	.object({ id: uuid, meal_id: uuid, kcal_low: kcal, kcal_mid: kcal, kcal_high: kcal, protein_g: grams })
	.refine(ordered, 'Calories must run low, mid, high');
const drink = z.object({
	id: uuid,
	local_date: date,
	drunk_at: instant,
	name: text(80).min(1),
	ml: z.number().positive().max(5000),
	abv: z.number().min(0).max(96),
	kcal
});
const score = int(1, 5).nullable();
const daily = z.object({
	local_date: date,
	steps: int(0, 200_000).nullable().optional(),
	sleep: score.optional(),
	energy: score.optional(),
	soreness: score.optional(),
	cigarettes: int(0, 200).nullable().optional(),
	fully_logged: z.boolean().optional(),
	note: text(2000).nullable().optional()
});
const measurement = z
	.object({ id: uuid, local_date: date, kind: z.enum(['weight_kg', 'waist_cm']), value: z.number().min(30).max(300) });

export const targets = z.object({
	height_cm: z.number().min(100).max(250),
	weight_min_kg: z.number().min(30).max(300),
	weight_max_kg: z.number().min(30).max(300),
	kcal: int(1000, 8000),
	protein_min_g: int(0, 500),
	protein_max_g: int(0, 500),
	walk_steps: int(500, 100_000),
	week_strength: int(0, 14),
	week_climb: int(0, 14),
	min_week_strength: int(0, 14),
	min_week_climb: int(0, 14)
});
export const settings = z.object({
	targets,
	drink_presets: z
		.array(
			z.object({
				id: z.string().min(1).max(60),
				name: text(80).min(1),
				ml: z.number().positive().max(5000),
				abv: z.number().min(0).max(96),
				kcal
			})
		)
		.max(30),
	track_cigarettes: z.boolean(),
	instant_estimates: z.boolean(),
	variants: z.record(slug, variant)
});

const opId = z.string().min(8).max(120);
const op = <K extends string, T extends z.ZodType>(kind: K, data: T) =>
	z.object({ id: opId, kind: z.literal(kind), data });
export const opSchema = z.discriminatedUnion('kind', [
	op('session.save', session),
	op('meal.save', meal),
	op('estimate.save', estimate),
	op('drink.save', drink),
	op('daily.save', daily),
	op('measurement.save', measurement),
	op(
		'entry.delete',
		z.object({ table: z.enum(['sessions', 'meals', 'meal_photos', 'drinks', 'measurements']), id: uuid })
	),
	op('note.read', z.object({ id: uuid })),
	op('proposal.decide', z.object({ id: uuid, accept: z.boolean() })),
	op('settings.save', settings.partial())
]);

const exercise = z.object({
	slug,
	name: z.string().min(1).max(80),
	ladder: slug.optional(),
	reps: z.tuple([int(0, 500), int(1, 500)]).optional(),
	seconds: z.tuple([int(0, 3600), int(1, 3600)]).optional(),
	per_side: z.boolean().optional(),
	easier: z.string().max(200).optional(),
	harder: z.string().max(200).optional()
});
const week = int(1, 104);
const day = z.array(slug).max(8);
export const planSchema = z
	.strictObject({
		name: z.string().min(1).max(120),
		start_date: date,
		weeks: week,
		schedule: z.strictObject({ mon: day, tue: day, wed: day, thu: day, fri: day, sat: day, sun: day }),
		sets_by_week: z
			.array(
				z.strictObject({
					weeks: z.array(week).min(1),
					sets: int(1, 10),
					first_two_exercises_sets: int(1, 10).optional(),
					strength_sessions: z.array(z.enum(['strength_a', 'strength_b'])).optional(),
					focus: z.string().max(200)
				})
			)
			.min(1),
		rest_seconds: z.object({ default: int(0, 900) }).catchall(int(0, 900)),
		target_reps_in_reserve: int(0, 4),
		sessions: z.strictObject({
			strength_a: z.array(exercise).min(1).max(15),
			strength_b: z.array(exercise).min(1).max(15),
			test: z
				.array(
					z.object({
						slug,
						measure: z.enum(['max_reps', 'seconds']),
						per_side: z.boolean().optional(),
						cap: int(1, 3600).optional()
					})
				)
				.max(15)
		}),
		ladders: z.record(
			slug,
			z.array(z.object({ best: z.tuple([int(0, 500), int(0, 500).nullable()]), do: z.string().max(300) }))
		)
	})
	.refine(
		(p) => Array.from({ length: p.weeks }, (_, i) => i + 1).every((n) => p.sets_by_week.some((w) => w.weeks.includes(n))),
		'sets_by_week must cover every week'
	);

/** A short, readable reason, safe to show or return to Claude. */
export const explain = (e: z.ZodError) =>
	e.issues
		.slice(0, 5)
		.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`)
		.join('; ');
