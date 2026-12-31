import type { NewOp } from '#lib/client/sync.ts';
import type { Op } from '#lib/types.ts';
import { applyOnce } from '#lib/server/services/log.ts';

export const id = () => crypto.randomUUID();
export const op = (o: NewOp) => ({ ...o, id: id() }) as Op;
export const run = (o: NewOp) => applyOnce(op(o));

export function meal(over: Partial<Extract<Op, { kind: 'meal.save' }>['data']> = {}) {
	const data = { id: id(), local_date: '2027-01-05', eaten_at: '2027-01-05T12:30:00.000Z', description: 'Beans on toast', photos_expected: 0, ...over };
	run({ kind: 'meal.save', data });
	return data.id;
}
export const mine = (meal_id: string, kcal = 600) =>
	run({ kind: 'estimate.save', data: { id: id(), meal_id, kcal_low: kcal, kcal_mid: kcal, kcal_high: kcal, protein_g: 20 } });
