import type Database from 'better-sqlite3';

export type Migration = { name: string; sql: string };

/** Applies any migrations not yet recorded, each in its own transaction. */
export function migrate(db: Database.Database, migrations: Migration[]): string[] {
	db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
	const done = new Set(
		(db.prepare('SELECT name FROM schema_migrations').all() as { name: string }[]).map((r) => r.name)
	);
	const applied: string[] = [];
	for (const m of [...migrations].sort((a, b) => a.name.localeCompare(b.name))) {
		if (done.has(m.name)) continue;
		db.transaction(() => {
			db.exec(m.sql);
			db.prepare('INSERT INTO schema_migrations VALUES (?, ?)').run(m.name, new Date().toISOString());
		})();
		applied.push(m.name);
	}
	return applied;
}
