import { self } from '$app/service-worker';
import { version } from '$app/env';
import { assets, immutable } from '$app/manifest';
import { flush } from '../lib/client/sync.ts';

const CACHE = `app-${version}`;
const SHELL = '/';
const url = (path: string) => (path.startsWith('/') ? path : `/${path}`);
const FILES = [...immutable, ...assets].map((a) => url(a.path));
/** These need the server. Everything else that is a page opens from the cached shell. */
const SERVER = /^\/(api|oauth|mcp|\.well-known)(\/|$)/;

self.addEventListener('install', (event) => {
	event.waitUntil(caches.open(CACHE).then((c) => c.addAll([SHELL, ...FILES])));
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
			await self.clients.claim();
		})()
	);
});

self.addEventListener('message', (event) => {
	if (event.data === 'update') void self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
	const { request } = event;
	const { origin, pathname } = new URL(request.url);
	if (request.method !== 'GET' || origin !== self.location.origin || SERVER.test(pathname)) return;
	const key = request.mode === 'navigate' ? SHELL : FILES.includes(pathname) ? pathname : null;
	if (!key) return;
	// The shell and its scripts come from the same cache, so they always match.
	event.respondWith(caches.open(CACHE).then(async (c) => (await c.match(key)) ?? fetch(request)));
});

self.addEventListener('sync', ((event: ExtendableEvent) => {
	const channel = new BroadcastChannel('fitness-sync');
	event.waitUntil(flush(() => channel.postMessage('changed')).finally(() => channel.close()));
}) as EventListener);
