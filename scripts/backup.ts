// Nightly backup: a consistent copy of the database, plus photos, then copied off the server.
import Database from 'better-sqlite3';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const source = resolve(process.env.DATABASE_PATH || 'data/fitness.db');
const photos = resolve(process.env.PHOTO_DIR || 'data/photos');
const target = resolve(process.env.BACKUP_DIR || 'data/backups');
const keep = Math.max(1, Number(process.env.BACKUP_KEEP) || 30);

mkdirSync(join(target, 'db'), { recursive: true, mode: 0o700 });
mkdirSync(join(target, 'photos'), { recursive: true, mode: 0o700 });

// SQLite's own online backup is safe while the app is writing. A plain file copy is not.
const file = join(target, 'db', `fitness-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
const db = new Database(source, { readonly: true, fileMustExist: true });
await db.backup(file);
db.close();

const copy = new Database(file);
copy.pragma('journal_mode = DELETE');
const check = copy.pragma('integrity_check', { simple: true });
const live = new Set(
	(copy.prepare('SELECT path FROM meal_photos WHERE deleted_at IS NULL').all() as { path: string }[]).flatMap((r) => [
		r.path,
		r.path.replace('.jpg', '.coach.jpg')
	])
);
copy.close();
if (check !== 'ok') throw new Error(`Backup failed its integrity check: ${check}`);

// Photos never change once written, so only new ones are copied. Ones Al deleted go from here too.
let added = 0;
for (const f of live) {
	const to = join(target, 'photos', f);
	if (existsSync(to) || !existsSync(join(photos, f))) continue;
	copyFileSync(join(photos, f), to);
	added++;
}
for (const f of readdirSync(join(target, 'photos'))) if (!live.has(f)) rmSync(join(target, 'photos', f));

const old = readdirSync(join(target, 'db')).filter((f) => /^fitness-.*\.db$/.test(f)).sort().slice(0, -keep);
for (const f of old) rmSync(join(target, 'db', f));
console.log(`Saved ${file} and ${added} new photo files`);

const remote = process.env.BACKUP_REMOTE;
if (!remote) {
	console.error('BACKUP_REMOTE is not set, so this backup exists only on this machine.');
	process.exit(2);
}
const sent = spawnSync('rclone', ['sync', target, remote], { stdio: 'inherit' });
if (sent.status !== 0) {
	console.error('Copying off the server failed.');
	process.exit(1);
}
console.log(`Copied to ${remote}`);
