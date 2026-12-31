import { defineConfig, devices } from '@playwright/test';

// Runs the production build against a throwaway database, in the Chrome already installed.
// E2E_PORT lets suites run side by side, each with its own server and data.
const PORT = Number(process.env.E2E_PORT || 4199);
export default defineConfig({
	testDir: 'tests/e2e',
	workers: 2,
	timeout: 25_000,
	reporter: 'list',
	outputDir: `test-results/${PORT}`,
	globalTeardown: './tests/e2e/teardown.ts',
	use: { ...devices['Pixel 5'], channel: 'chrome',
		// Keeps the tests on this machine: the consent redirect to claude.ai goes nowhere.
		launchOptions: { args: ['--host-resolver-rules=MAP claude.ai ~NOTFOUND'] },
		 actionTimeout: 6_000, baseURL: `http://localhost:${PORT}`, screenshot: 'only-on-failure' },
	webServer: {
		command: 'node tests/e2e/server.ts',
		url: `http://localhost:${PORT}/.well-known/oauth-protected-resource`,
		env: { PORT: String(PORT), ORIGIN: `http://localhost:${PORT}`, BODY_SIZE_LIMIT: '8M' }
	}
});
