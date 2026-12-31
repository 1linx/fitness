import { drinkUnits } from '../../food.ts';
import type { DeletableTable, Drink, Estimate, Measurement, Op, Session } from '../../types.ts';
import { claimOp, db, now } from '../db.ts';
import { UserError } from '../errors.ts';
import { removePhotoFiles } from '../photos.ts';
import { queueEstimate } from '../estimates.ts';
import { decide } from './plans.ts';
import { saveSettings } from './settings.ts';

export function saveSession(s: Session) {
	const at = now();
	db()
		.prepare(
			`INSERT INTO sessions (id, local_date, type, status, duration_min, effort_1_10, notes, created_at, updated_at)
			 VALUES (@id, @local_date, @type, @status, @duration_min, @effort_1_10, @notes, @at, @at)
			 ON CONFLICT (id) DO UPDATE SET local_date = @local_date, type = @type, status = @status,
				duration_min = @duration_min, effort_1_10 = @effort_1_10, notes = @notes, updated_at = @at`
		)
		.run({ ...s, sets: null, at });
	const put = db().prepare(
		`INSERT INTO sets (id, session_id, exercise_slug, variant, set_no, reps, seconds, added_kg, reps_in_reserve, created_at, updated_at)
		 VALUES (@id, @session_id, @exercise_slug, @variant, @set_no, @reps, @seconds, @added_kg, @reps_in_reserve, @at, @at)
		 ON CONFLICT (id) DO UPDATE SET variant = @variant, set_no = @set_no, reps = @reps, seconds = @seconds,
			added_kg = @added_kg, reps_in_reserve = @reps_in_reserve, updated_at = @at, deleted_at = NULL
		 WHERE session_id = @session_id`
	);
	for (const x of s.sets) put.run({ ...x, session_id: s.id, at });
	db()
		.prepare(
			`UPDATE sets SET deleted_at = ?, updated_at = ? WHERE session_id = ? AND deleted_at IS NULL
			 AND id NOT IN (SELECT value FROM json_each(?))`
		)
		.run(at, at, s.id, JSON.stringify(s.sets.map((x) => x.id)));
}

type MealInput = Extract<Op, { kind: 'meal.save' }>['data'];

export function saveMeal(m: MealInput) {
	const at = now();
	db()
		.prepare(
			`INSERT INTO meals (id, local_date, eaten_at, description, photos_expected, created_at, updated_at)
			 VALUES (@id, @local_date, @eaten_at, @description, @photos_expected, @at, @at)
			 ON CONFLICT (id) DO UPDATE SET local_date = @local_date, eaten_at = @eaten_at,
				description = @description, updated_at = @at`
		)
		.run({
			id: m.id,
			local_date: m.local_date,
			eaten_at: m.eaten_at,
			description: m.description,
			photos_expected: m.photos_expected,
			at
		});
	const copy = m.copy_from && bestEstimate(m.copy_from);
	if (copy && !bestEstimate(m.id)) {
		db()
			.prepare(
				`INSERT INTO meal_estimates SELECT ?, ?, kcal_low, kcal_mid, kcal_high, protein_g, items_json,
					confidence, assumptions, source, model, ?, ?, NULL FROM best_estimates WHERE meal_id = ?`
			)
			.run(crypto.randomUUID(), m.id, at, at, m.copy_from);
	}
	refreshMealStatus(m.id);
}

const bestEstimate = (mealId: string) =>
	db().prepare('SELECT source FROM best_estimates WHERE meal_id = ?').get(mealId) as
		| { source: Estimate['source'] }
		| undefined;

const STATUS = { user: 'confirmed', coach: 'estimated', auto: 'auto_estimated' } as const;

function refreshMealStatus(mealId: string) {
	const best = bestEstimate(mealId);
	db()
		.prepare('UPDATE meals SET status = ?, updated_at = ? WHERE id = ?')
		.run(best ? STATUS[best.source] : 'pending', now(), mealId);
}

export type EstimateInput = Pick<Estimate, 'kcal_low' | 'kcal_mid' | 'kcal_high' | 'protein_g' | 'source'> &
	Partial<Pick<Estimate, 'items' | 'confidence' | 'assumptions'>> & { id: string; meal_id: string; model?: string };

/** Adds a row, never overwrites. Which one shows is decided by the best_estimates view. */
export function addEstimate(e: EstimateInput) {
	const meal = db().prepare('SELECT status FROM meals WHERE id = ? AND deleted_at IS NULL').get(e.meal_id);
	if (!meal) throw new UserError('There is no meal with that id', 404);
	if (e.source !== 'user' && bestEstimate(e.meal_id)?.source === 'user')
		throw new UserError('Al has set his own numbers for this meal, so they stand. Nothing was changed.', 409);
	const at = now();
	db()
		.prepare(
			`INSERT INTO meal_estimates (id, meal_id, kcal_low, kcal_mid, kcal_high, protein_g, items_json, confidence,
				assumptions, source, model, created_at, updated_at)
			 VALUES (@id, @meal_id, @kcal_low, @kcal_mid, @kcal_high, @protein_g, @items_json, @confidence,
				@assumptions, @source, @model, @at, @at)`
		)
		.run({
			id: e.id,
			meal_id: e.meal_id,
			kcal_low: e.kcal_low,
			kcal_mid: e.kcal_mid,
			kcal_high: e.kcal_high,
			protein_g: e.protein_g,
			source: e.source,
			items_json: JSON.stringify(e.items ?? []),
			confidence: e.confidence ?? null,
			assumptions: e.assumptions ?? null,
			model: e.model ?? null,
			at
		});
	refreshMealStatus(e.meal_id);
}

export function saveDrink(d: Omit<Drink, 'units'>) {
	db()
		.prepare(
			`INSERT INTO drinks (id, local_date, drunk_at, name, ml, abv, units, kcal, created_at, updated_at)
			 VALUES (@id, @local_date, @drunk_at, @name, @ml, @abv, @units, @kcal, @at, @at)
			 ON CONFLICT (id) DO UPDATE SET local_date = @local_date, drunk_at = @drunk_at, name = @name,
				ml = @ml, abv = @abv, units = @units, kcal = @kcal, updated_at = @at`
		)
		.run({ ...d, units: drinkUnits(d.ml, d.abv), at: now() });
}

const DAILY = ['steps', 'sleep', 'energy', 'soreness', 'cigarettes', 'fully_logged', 'note'] as const;

/** Only the fields present are changed, so steps and a check-in can arrive separately. */
export function saveDaily(d: Extract<Op, { kind: 'daily.save' }>['data']) {
	const at = now();
	db()
		.prepare('INSERT OR IGNORE INTO daily (id, local_date, created_at, updated_at) VALUES (?, ?, ?, ?)')
		.run(crypto.randomUUID(), d.local_date, at, at);
	for (const key of DAILY) {
		const v = d[key];
		if (v === undefined) continue;
		db()
			.prepare(`UPDATE daily SET ${key} = ?, updated_at = ?, deleted_at = NULL WHERE local_date = ?`)
			.run(typeof v === 'boolean' ? Number(v) : v, at, d.local_date);
	}
}

export function saveMeasurement(m: Measurement) {
	db()
		.prepare(
			`INSERT INTO measurements (id, local_date, kind, value, created_at, updated_at)
			 VALUES (@id, @local_date, @kind, @value, @at, @at)
			 ON CONFLICT (id) DO UPDATE SET local_date = @local_date, value = @value, updated_at = @at`
		)
		.run({ ...m, at: now() });
}

/** Rows are kept as soft deletes. Photo files really are removed. */
export function deleteEntry(table: DeletableTable, id: string) {
	const at = now();
	const photos =
		table === 'meal_photos'
			? [id]
			: table === 'meals'
				? (db().prepare('SELECT id FROM meal_photos WHERE meal_id = ? AND deleted_at IS NULL').all(id) as { id: string }[]).map((r) => r.id)
				: [];
	db().prepare(`UPDATE ${table} SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(at, at, id);
	for (const p of photos) {
		db().prepare('UPDATE meal_photos SET deleted_at = ?, updated_at = ? WHERE id = ?').run(at, at, p);
		removePhotoFiles(p);
	}
}

export function addNote(id: string, body: string, kind: string) {
	const at = now();
	db()
		.prepare('INSERT INTO coach_notes (id, body, kind, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
		.run(id, body, kind, at, at);
}

function run(op: Op) {
	switch (op.kind) {
		case 'session.save':
			return saveSession(op.data);
		case 'meal.save':
			return saveMeal(op.data);
		case 'estimate.save':
			return addEstimate({ ...op.data, source: 'user' });
		case 'drink.save':
			return saveDrink(op.data);
		case 'daily.save':
			return saveDaily(op.data);
		case 'measurement.save':
			return saveMeasurement(op.data);
		case 'entry.delete':
			return deleteEntry(op.data.table, op.data.id);
		case 'note.read':
			db().prepare('UPDATE coach_notes SET read_at = COALESCE(read_at, ?) WHERE id = ?').run(now(), op.data.id);
			return;
		case 'proposal.decide':
			return decide(op.data.id, op.data.accept);
		case 'settings.save':
			return saveSettings(op.data);
	}
}

/** Applies one queued write exactly once, however many times it is sent. */
export function applyOnce(op: Op): { duplicate: boolean } {
	const fresh = db().transaction(() => {
		if (!claimOp(op.id)) return false;
		run(op);
		return true;
	})();
	if (fresh && op.kind === 'meal.save') queueEstimate(op.data.id);
	return { duplicate: !fresh };
}
