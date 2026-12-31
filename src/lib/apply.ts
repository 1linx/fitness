import { drinkUnits } from './food.ts';
import type { Daily, Op, State } from './types.ts';

const upsert = <T extends { id: string }>(rows: T[], row: T): T[] =>
	rows.some((r) => r.id === row.id) ? rows.map((r) => (r.id === row.id ? { ...r, ...row } : r)) : [...rows, row];

const EMPTY_DAY: Omit<Daily, 'local_date'> = {
	steps: null,
	sleep: null,
	energy: null,
	soreness: null,
	cigarettes: null,
	fully_logged: false,
	note: null
};

/** What the server will do with a write, applied on the phone straight away. */
export function applyOp(s: State, op: Op): State {
	switch (op.kind) {
		case 'session.save':
			return { ...s, sessions: upsert(s.sessions, op.data) };
		case 'meal.save': {
			const { photos_expected: _, copy_from, ...m } = op.data;
			const old = s.meals.find((x) => x.id === m.id);
			const source = copy_from ? s.meals.find((x) => x.id === copy_from) : undefined;
			return {
				...s,
				meals: upsert(s.meals, {
					...m,
					photo_ids: old?.photo_ids ?? [],
					estimate: old?.estimate ?? source?.estimate ?? null,
					status: old?.status ?? (source?.estimate ? source.status : 'pending')
				})
			};
		}
		case 'estimate.save': {
			const { id: _, meal_id, ...e } = op.data;
			const estimate = { ...e, items: [], confidence: null, assumptions: null, source: 'user' as const };
			return { ...s, meals: s.meals.map((m) => (m.id === meal_id ? { ...m, estimate, status: 'confirmed' } : m)) };
		}
		case 'drink.save':
			return { ...s, drinks: upsert(s.drinks, { ...op.data, units: drinkUnits(op.data.ml, op.data.abv) }) };
		case 'daily.save': {
			const old = s.daily.find((d) => d.local_date === op.data.local_date) ?? { ...EMPTY_DAY, local_date: op.data.local_date };
			return { ...s, daily: [...s.daily.filter((d) => d !== old), { ...old, ...op.data }] };
		}
		case 'measurement.save':
			return { ...s, measurements: upsert(s.measurements, op.data) };
		case 'entry.delete': {
			const { table, id } = op.data;
			if (table === 'meal_photos')
				return { ...s, meals: s.meals.map((m) => ({ ...m, photo_ids: m.photo_ids.filter((p) => p !== id) })) };
			return { ...s, [table]: (s[table] as { id: string }[]).filter((r) => r.id !== id) };
		}
		case 'note.read':
			return { ...s, notes: s.notes.map((n) => (n.id === op.data.id ? { ...n, read_at: n.read_at ?? 'now' } : n)) };
		case 'proposal.decide':
			return {
				...s,
				proposals: s.proposals.map((p) =>
					p.id === op.data.id ? { ...p, status: op.data.accept ? 'accepted' : 'declined' } : p
				)
			};
		case 'settings.save':
			return { ...s, settings: { ...s.settings, ...op.data } };
	}
}

export const addPhoto = (s: State, mealId: string, photoId: string): State => ({
	...s,
	meals: s.meals.map((m) =>
		m.id === mealId && !m.photo_ids.includes(photoId) ? { ...m, photo_ids: [...m.photo_ids, photoId] } : m
	)
});
