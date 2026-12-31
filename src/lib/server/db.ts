import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { migrate } from '../../../migrations/migrate.ts';
import { config } from './config.ts';
import seed from './plan-seed.json';

const files = import.meta.glob('../../../migrations/*.sql', { query: '?raw', import: 'default', eager: true });

function open(): Database.Database {
	if (config.databasePath !== ':memory:') mkdirSync(dirname(config.databasePath), { recursive: true });
	const db = new Database(process.env.DATABASE_PATH === ':memory:' ? ':memory:' : config.databasePath);
	db.pragma('journal_mode = WAL');
	db.pragma('synchronous = NORMAL');
	db.pragma('foreign_keys = ON');
	db.pragma('busy_timeout = 5000');
	db.pragma('cache_size = -4000');
	migrate(
		db,
		Object.entries(files).map(([path, sql]) => ({ name: path.split('/').pop()!, sql: sql as string }))
	);
	if (!db.prepare('SELECT 1 FROM plan_versions').get()) {
		const at = new Date().toISOString();
		db.prepare(
			`INSERT INTO plan_versions (id, json, active_from, source, note, created_at, updated_at)
			 VALUES (?, ?, ?, 'seed', 'Starting plan', ?, ?)`
		).run(crypto.randomUUID(), JSON.stringify(seed), seed.start_date, at, at);
	}
	return db;
}

let instance: Database.Database | undefined;

/** Opened on first use, so building the app never touches a database. */
export const db = () => (instance ??= open());
export const now = () => new Date().toISOString();

/** Marks a write as applied. False means it already was, so the caller should do nothing. */
export const claimOp = (id: string) =>
	db().prepare('INSERT OR IGNORE INTO sync_ops VALUES (?, ?)').run(id, now()).changes === 1;
