import type { Daily, Drink, Measurement, Meal } from './types.ts';

export const drinkUnits = (ml: number, abv: number) => Math.round(((ml * abv) / 1000) * 100) / 100;

/** Calories from the alcohol alone: a starting point for a custom drink. */
export const drinkKcal = (ml: number, abv: number) => Math.round(ml * (abv / 100) * 0.789 * 7);

export type DayFood = {
	kcal: number;
	protein_g: number;
	units: number;
	waiting: number;
	/** True only when Al marked the day fully logged and every meal has an estimate. */
	counts: boolean;
};

export function dayFood(date: string, meals: Meal[], drinks: Drink[], daily: Daily[]): DayFood {
	const m = meals.filter((x) => x.local_date === date);
	const d = drinks.filter((x) => x.local_date === date);
	const waiting = m.filter((x) => !x.estimate).length;
	return {
		kcal: Math.round(m.reduce((n, x) => n + (x.estimate?.kcal_mid ?? 0), 0) + d.reduce((n, x) => n + x.kcal, 0)),
		protein_g: Math.round(m.reduce((n, x) => n + (x.estimate?.protein_g ?? 0), 0)),
		units: Math.round(d.reduce((n, x) => n + x.units, 0) * 10) / 10,
		waiting,
		counts: waiting === 0 && !!daily.find((x) => x.local_date === date)?.fully_logged
	};
}

export const mean = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
export const round1 = (n: number | null) => (n === null ? null : Math.round(n * 10) / 10);

/** Mean weight over the 7 days ending on `date`. */
export function weightAverage(date: string, from: string, measurements: Measurement[]) {
	const xs = measurements.filter((m) => m.kind === 'weight_kg' && m.local_date > from && m.local_date <= date);
	return { kg: round1(mean(xs.map((m) => m.value))), readings: xs.length };
}
