import type { Weekday } from './dates.ts';

export type Variant = 'easier' | 'main' | 'harder';
export type SessionType = 'strength_a' | 'strength_b' | 'climb' | 'walk' | 'test' | 'other';

export type Exercise = {
	slug: string;
	name: string;
	ladder?: string;
	reps?: [number, number];
	seconds?: [number, number];
	per_side?: boolean;
	easier?: string;
	harder?: string;
};
export type TestItem = { slug: string; measure: 'max_reps' | 'seconds'; per_side?: boolean; cap?: number };
export type WeekSets = {
	weeks: number[];
	sets: number;
	first_two_exercises_sets?: number;
	strength_sessions?: string[];
	focus: string;
};
export type Plan = {
	name: string;
	start_date: string;
	weeks: number;
	schedule: Record<Weekday, string[]>;
	sets_by_week: WeekSets[];
	rest_seconds: { default: number; [slug: string]: number };
	target_reps_in_reserve: number;
	sessions: { strength_a: Exercise[]; strength_b: Exercise[]; test: TestItem[] };
	ladders: Record<string, { best: [number, number | null]; do: string }[]>;
};

export type SetRow = {
	id: string;
	exercise_slug: string;
	variant: Variant;
	set_no: number;
	reps: number | null;
	seconds: number | null;
	added_kg: number | null;
	reps_in_reserve: number | null;
};
export type Session = {
	id: string;
	local_date: string;
	type: SessionType;
	status: 'partial' | 'done';
	duration_min: number | null;
	effort_1_10: number | null;
	notes: string | null;
	sets: SetRow[];
};
export type EstimateItem = { name: string; kcal?: number; protein_g?: number };
export type Estimate = {
	kcal_low: number;
	kcal_mid: number;
	kcal_high: number;
	protein_g: number;
	items: EstimateItem[];
	confidence: 'low' | 'medium' | 'high' | null;
	assumptions: string | null;
	source: 'auto' | 'coach' | 'user';
};
export type MealStatus = 'pending' | 'auto_estimated' | 'estimated' | 'confirmed';
export type Meal = {
	id: string;
	local_date: string;
	eaten_at: string;
	description: string | null;
	status: MealStatus;
	photo_ids: string[];
	estimate: Estimate | null;
};
export type Drink = {
	id: string;
	local_date: string;
	drunk_at: string;
	name: string;
	ml: number;
	abv: number;
	units: number;
	kcal: number;
};
export type Daily = {
	local_date: string;
	steps: number | null;
	sleep: number | null;
	energy: number | null;
	soreness: number | null;
	cigarettes: number | null;
	fully_logged: boolean;
	note: string | null;
};
export type Measurement = { id: string; local_date: string; kind: 'weight_kg' | 'waist_cm'; value: number };
export type CoachNote = {
	id: string;
	body: string;
	kind: 'checkin' | 'encouragement' | 'context';
	read_at: string | null;
	created_at: string;
};
export type Proposal = {
	id: string;
	change: unknown;
	reason: string;
	status: 'pending' | 'accepted' | 'declined';
	decided_at: string | null;
	created_at: string;
};
export type DrinkPreset = { id: string; name: string; ml: number; abv: number; kcal: number };
export type Targets = {
	height_cm: number;
	weight_min_kg: number;
	weight_max_kg: number;
	kcal: number;
	protein_min_g: number;
	protein_max_g: number;
	/** A day counts as walked with a logged walk, or at least this many steps. */
	walk_steps: number;
	week_strength: number;
	week_climb: number;
	min_week_strength: number;
	min_week_climb: number;
};
export type Settings = {
	targets: Targets;
	drink_presets: DrinkPreset[];
	track_cigarettes: boolean;
	instant_estimates: boolean;
	/** The version of each exercise Al is working on. Missing means the main one. */
	variants: Record<string, Variant>;
};

/** Everything the app needs to work offline. */
export type State = {
	plan: Plan;
	settings: Settings;
	sessions: Session[];
	meals: Meal[];
	drinks: Drink[];
	daily: Daily[];
	measurements: Measurement[];
	notes: CoachNote[];
	proposals: Proposal[];
	/** Best unaided set per exercise, over all time. */
	bests: Record<string, number>;
	instant: { available: boolean; month_usd: number; cap_usd: number };
};

/** One queued write. `id` makes it safe to send twice. */
export type Op = { id: string } & (
	| { kind: 'session.save'; data: Session }
	| {
			kind: 'meal.save';
			data: Pick<Meal, 'id' | 'local_date' | 'eaten_at' | 'description'> & {
				photos_expected: number;
				copy_from?: string;
			};
	  }
	| {
			kind: 'estimate.save';
			data: { id: string; meal_id: string } & Pick<Estimate, 'kcal_low' | 'kcal_mid' | 'kcal_high' | 'protein_g'>;
	  }
	| { kind: 'drink.save'; data: Omit<Drink, 'units'> }
	| { kind: 'daily.save'; data: { local_date: string } & Partial<Omit<Daily, 'local_date'>> }
	| { kind: 'measurement.save'; data: Measurement }
	| { kind: 'entry.delete'; data: { table: DeletableTable; id: string } }
	| { kind: 'note.read'; data: { id: string } }
	| { kind: 'proposal.decide'; data: { id: string; accept: boolean } }
	| { kind: 'settings.save'; data: Partial<Settings> }
);
export type DeletableTable = 'sessions' | 'meals' | 'meal_photos' | 'drinks' | 'measurements';
