import type { Settings } from '../../types.ts';
import { db, now } from '../db.ts';

export const DEFAULTS: Settings = {
	targets: {
		height_cm: 183,
		weight_min_kg: 68,
		weight_max_kg: 72,
		kcal: 2500,
		protein_min_g: 100,
		protein_max_g: 110,
		walk_steps: 6000,
		week_strength: 2,
		week_climb: 2,
		min_week_strength: 1,
		min_week_climb: 1
	},
	drink_presets: [
		{ id: 'pint', name: 'Pint', ml: 568, abv: 4.5, kcal: 215 },
		{ id: 'bottle', name: 'Bottle of beer', ml: 330, abv: 5, kcal: 140 },
		{ id: 'wine', name: 'Glass of wine', ml: 175, abv: 13, kcal: 160 },
		{ id: 'single', name: 'Single measure', ml: 25, abv: 40, kcal: 56 },
		{ id: 'double', name: 'Double measure', ml: 50, abv: 40, kcal: 112 }
	],
	track_cigarettes: false,
	instant_estimates: false,
	variants: {}
};

export function getSettings(): Settings {
	const rows = db().prepare('SELECT key, value_json FROM settings').all() as { key: string; value_json: string }[];
	const saved = Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value_json)])) as Partial<Settings>;
	return { ...DEFAULTS, ...saved, targets: { ...DEFAULTS.targets, ...saved.targets } };
}

export function saveSettings(patch: Partial<Settings>) {
	const put = db().prepare(
		`INSERT INTO settings VALUES (?, ?, ?)
		 ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
	);
	for (const [key, value] of Object.entries(patch))
		if (value !== undefined) put.run(key, JSON.stringify(value), now());
}
