import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';

const dir = `data/e2e-${process.env.PORT}`;
rmSync(dir, { recursive: true, force: true });
process.env.DATABASE_PATH = `${dir}/fitness.db`;
process.env.PHOTO_DIR = `${dir}/photos`;
delete process.env.ANTHROPIC_API_KEY;
const made = spawnSync('node', ['scripts/owner.ts'], { input: 'correct horse battery\n', stdio: ['pipe', 'inherit', 'inherit'] });
if (made.status !== 0) process.exit(1);
await import('../../build/index.js' as string);
