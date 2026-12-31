import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [
		sveltekit({
			adapter: adapter(),
			// Absolute asset paths, so the cached shell works at any URL.
			paths: { relative: false },
			// Kit's check rejects form posts with no Origin header, which is how Claude calls
			// /oauth/token. src/hooks.server.ts does a stricter check on everything else.
			csrf: { trustedOrigins: ['*'] },
			// Registered by hand in the app layout, so the update prompt can be shown.
			serviceWorker: { register: false },
			csp: {
				mode: 'auto',
				directives: {
					'default-src': ['self'],
					'script-src': ['self'],
					'style-src': ['self', 'unsafe-inline'],
					'img-src': ['self', 'blob:', 'data:'],
					'connect-src': ['self'],
					'worker-src': ['self'],
					'object-src': ['none'],
					'base-uri': ['self'],
					'frame-ancestors': ['none'],
					// Chrome applies form-action to the redirect after the consent form too.
					'form-action': ['self', 'https://claude.ai']
				}
			}
		})
	],
	server: { port: 3050, strictPort: true },
	test: {
		include: ['tests/unit/**/*.test.ts'],
		environment: 'node',
		setupFiles: ['tests/unit/setup.ts']
	}
});
