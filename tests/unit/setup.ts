import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll } from 'vitest';

// Each test file gets its own in-memory database and photo folder, and never a real API key.
const dir = mkdtempSync(join(tmpdir(), 'fitness-test-'));
process.env.DATABASE_PATH = ':memory:';
process.env.PHOTO_DIR = join(dir, 'photos');
process.env.ESTIMATE_MODEL = 'claude-haiku-5-5';
process.env.ESTIMATE_MONTHLY_CAP_USD = '2';
process.env.OAUTH_EXTRA_REDIRECT_URIS = '';
delete process.env.ANTHROPIC_API_KEY;
afterAll(() => rmSync(dir, { recursive: true, force: true }));
