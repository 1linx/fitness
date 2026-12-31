CREATE TABLE plan_versions (
	id TEXT PRIMARY KEY,
	json TEXT NOT NULL,
	active_from TEXT NOT NULL,
	source TEXT NOT NULL CHECK (source IN ('seed', 'coach', 'user')),
	note TEXT,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	deleted_at TEXT
);

CREATE TABLE sessions (
	id TEXT PRIMARY KEY,
	local_date TEXT NOT NULL,
	type TEXT NOT NULL CHECK (type IN ('strength_a', 'strength_b', 'climb', 'walk', 'test', 'other')),
	status TEXT NOT NULL CHECK (status IN ('partial', 'done')),
	duration_min INTEGER,
	effort_1_10 INTEGER CHECK (effort_1_10 BETWEEN 1 AND 10),
	notes TEXT,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	deleted_at TEXT
);
CREATE INDEX sessions_date ON sessions (local_date);

CREATE TABLE sets (
	id TEXT PRIMARY KEY,
	session_id TEXT NOT NULL REFERENCES sessions (id),
	exercise_slug TEXT NOT NULL,
	variant TEXT NOT NULL CHECK (variant IN ('easier', 'main', 'harder')),
	set_no INTEGER NOT NULL,
	reps INTEGER,
	seconds INTEGER,
	added_kg REAL,
	reps_in_reserve INTEGER CHECK (reps_in_reserve BETWEEN 0 AND 4),
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	deleted_at TEXT
);
CREATE INDEX sets_session ON sets (session_id);
CREATE INDEX sets_exercise ON sets (exercise_slug);

CREATE TABLE meals (
	id TEXT PRIMARY KEY,
	local_date TEXT NOT NULL,
	eaten_at TEXT NOT NULL,
	description TEXT,
	status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'auto_estimated', 'estimated', 'confirmed')),
	-- How many photos the phone will upload, so an instant estimate can wait for all of them.
	photos_expected INTEGER NOT NULL DEFAULT 0,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	deleted_at TEXT
);
CREATE INDEX meals_date ON meals (local_date);

CREATE TABLE meal_photos (
	id TEXT PRIMARY KEY,
	meal_id TEXT NOT NULL REFERENCES meals (id),
	path TEXT NOT NULL,
	width INTEGER NOT NULL,
	height INTEGER NOT NULL,
	bytes INTEGER NOT NULL,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	deleted_at TEXT
);
CREATE INDEX meal_photos_meal ON meal_photos (meal_id);

CREATE TABLE meal_estimates (
	id TEXT PRIMARY KEY,
	meal_id TEXT NOT NULL REFERENCES meals (id),
	kcal_low INTEGER NOT NULL,
	kcal_mid INTEGER NOT NULL,
	kcal_high INTEGER NOT NULL,
	protein_g REAL NOT NULL,
	items_json TEXT NOT NULL DEFAULT '[]',
	confidence TEXT CHECK (confidence IN ('low', 'medium', 'high')),
	assumptions TEXT,
	source TEXT NOT NULL CHECK (source IN ('auto', 'coach', 'user')),
	model TEXT,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	deleted_at TEXT
);
CREATE INDEX meal_estimates_meal ON meal_estimates (meal_id);

-- The estimate to show: user, then coach, then auto; newest within a source.
CREATE VIEW best_estimates AS
SELECT * FROM (
	SELECT e.*, ROW_NUMBER() OVER (
		PARTITION BY meal_id
		ORDER BY CASE source WHEN 'user' THEN 0 WHEN 'coach' THEN 1 ELSE 2 END, created_at DESC, e.rowid DESC
	) AS rank
	FROM meal_estimates e WHERE deleted_at IS NULL
) WHERE rank = 1;

CREATE TABLE api_usage (
	id TEXT PRIMARY KEY,
	created_at TEXT NOT NULL,
	meal_id TEXT,
	model TEXT NOT NULL,
	input_tokens INTEGER NOT NULL,
	output_tokens INTEGER NOT NULL,
	cost_usd REAL NOT NULL,
	outcome TEXT NOT NULL
);

CREATE TABLE drinks (
	id TEXT PRIMARY KEY,
	local_date TEXT NOT NULL,
	drunk_at TEXT NOT NULL,
	name TEXT NOT NULL,
	ml REAL NOT NULL,
	abv REAL NOT NULL,
	units REAL NOT NULL,
	kcal INTEGER NOT NULL,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	deleted_at TEXT
);
CREATE INDEX drinks_date ON drinks (local_date);

CREATE TABLE daily (
	id TEXT PRIMARY KEY,
	local_date TEXT NOT NULL UNIQUE,
	steps INTEGER,
	sleep INTEGER CHECK (sleep BETWEEN 1 AND 5),
	energy INTEGER CHECK (energy BETWEEN 1 AND 5),
	soreness INTEGER CHECK (soreness BETWEEN 1 AND 5),
	cigarettes INTEGER,
	fully_logged INTEGER NOT NULL DEFAULT 0,
	note TEXT,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	deleted_at TEXT
);

CREATE TABLE measurements (
	id TEXT PRIMARY KEY,
	local_date TEXT NOT NULL,
	kind TEXT NOT NULL CHECK (kind IN ('weight_kg', 'waist_cm')),
	value REAL NOT NULL,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	deleted_at TEXT
);
CREATE INDEX measurements_date ON measurements (local_date);

CREATE TABLE coach_notes (
	id TEXT PRIMARY KEY,
	body TEXT NOT NULL,
	kind TEXT NOT NULL CHECK (kind IN ('checkin', 'encouragement', 'context')),
	read_at TEXT,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	deleted_at TEXT
);

CREATE TABLE plan_proposals (
	id TEXT PRIMARY KEY,
	change_json TEXT NOT NULL,
	reason TEXT NOT NULL,
	status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
	decided_at TEXT,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	deleted_at TEXT
);

CREATE TABLE settings (
	key TEXT PRIMARY KEY,
	value_json TEXT NOT NULL,
	updated_at TEXT NOT NULL
);

-- Every write that has been applied, so a retry after a lost reply does nothing.
CREATE TABLE sync_ops (
	id TEXT PRIMARY KEY,
	applied_at TEXT NOT NULL
);

CREATE TABLE auth_owner (
	id INTEGER PRIMARY KEY CHECK (id = 1),
	password_hash TEXT NOT NULL,
	updated_at TEXT NOT NULL
);

CREATE TABLE auth_sessions (
	token_hash TEXT PRIMARY KEY,
	created_at TEXT NOT NULL,
	expires_at TEXT NOT NULL
);

CREATE TABLE auth_clients (
	id TEXT PRIMARY KEY,
	name TEXT NOT NULL,
	redirect_uris_json TEXT NOT NULL,
	created_at TEXT NOT NULL
);

-- One row per approved connection. Revoking it kills every token under it.
CREATE TABLE auth_grants (
	id TEXT PRIMARY KEY,
	client_id TEXT NOT NULL REFERENCES auth_clients (id),
	created_at TEXT NOT NULL,
	last_used_at TEXT,
	revoked_at TEXT
);

CREATE TABLE auth_codes (
	code_hash TEXT PRIMARY KEY,
	grant_id TEXT NOT NULL REFERENCES auth_grants (id),
	redirect_uri TEXT NOT NULL,
	code_challenge TEXT NOT NULL,
	expires_at TEXT NOT NULL,
	used_at TEXT
);

CREATE TABLE auth_tokens (
	token_hash TEXT PRIMARY KEY,
	kind TEXT NOT NULL CHECK (kind IN ('access', 'refresh')),
	grant_id TEXT NOT NULL REFERENCES auth_grants (id),
	expires_at TEXT NOT NULL,
	used_at TEXT
);
CREATE INDEX auth_tokens_grant ON auth_tokens (grant_id);
