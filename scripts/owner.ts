// Creates the one owner account, or changes its password.
//   npm run owner            asks for a password
//   echo "..." | npm run owner
import { hash } from '@node-rs/argon2';
import Database from 'better-sqlite3';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { migrate } from '../migrations/migrate.ts';

async function ask(): Promise<string> {
	const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
	const answer = await new Promise<string>((done) => {
		rl.question('New password (12 characters or more): ', done);
		// Don't show what is typed.
		if (process.stdin.isTTY) (rl as unknown as { _writeToOutput: () => void })._writeToOutput = () => {};
	});
	rl.close();
	console.log();
	return answer;
}

const password = await ask();
if (password.length < 12) {
	console.error('Too short. Use at least 12 characters.');
	process.exit(1);
}
const path = resolve(process.env.DATABASE_PATH || 'data/fitness.db');
mkdirSync(dirname(path), { recursive: true });
const db = new Database(path);
db.pragma('journal_mode = WAL');
const dir = new URL('../migrations/', import.meta.url);
migrate(
	db,
	readdirSync(dir)
		.filter((f) => f.endsWith('.sql'))
		.map((name) => ({ name, sql: readFileSync(new URL(name, dir), 'utf8') }))
);
// argon2id with OWASP's minimum settings, so one login needs 19MB for a moment and no more.
const password_hash = await hash(password, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 });
db.transaction(() => {
	db.prepare(
		`INSERT INTO auth_owner VALUES (1, ?, ?)
		 ON CONFLICT (id) DO UPDATE SET password_hash = excluded.password_hash, updated_at = excluded.updated_at`
	).run(password_hash, new Date().toISOString());
	db.prepare('DELETE FROM auth_sessions').run();
})();
db.close();
console.log(`Password saved in ${path}. Any signed-in devices have been signed out.`);
