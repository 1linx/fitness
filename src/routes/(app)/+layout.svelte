<script lang="ts">
	import '../../app.css';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { store } from '#lib/client/store.svelte.ts';
	import Sheet from '#lib/components/Sheet.svelte';
	import type { Entry } from '#lib/client/sync.ts';

	let { children } = $props();
	let waitingWorker = $state.raw<ServiceWorker | null>(null);
	let showQueue = $state(false);
	const onLogin = $derived(page.url.pathname === '/login');
	const failed = $derived(store.queue.filter((e) => e.error).length);
	const unread = $derived(
		(store.view?.notes.some((n) => !n.read_at && n.kind !== 'context') || store.view?.proposals.some((p) => p.status === 'pending')) ?? false
	);
	const tabs = [
		{ href: '/', label: 'Today', d: 'M4 11l8-7 8 7v9H4z' },
		{ href: '/progress', label: 'Progress', d: 'M4 19V5M4 19h16M8 15l4-5 3 3 4-6' },
		{ href: '/coach', label: 'Coach', d: 'M4 5h16v11H10l-5 4v-4H4z' },
		{ href: '/settings', label: 'Settings', d: 'M4 8h9M17 8h3M4 16h3M11 16h9M15 5v6M9 13v6' }
	];

	onMount(() => {
		store.start().then(() => {
			if (!store.base && store.status === 'signed_out' && !onLogin) goto('/login');
		});
		navigator.storage?.persist?.();
		navigator.serviceWorker?.register('/service-worker.js', { type: 'module' }).then((reg) => {
			const watch = (w: ServiceWorker | null) => {
				const check = () => w?.state === 'installed' && navigator.serviceWorker.controller && (waitingWorker = w);
				check();
				w?.addEventListener('statechange', check);
			};
			watch(reg.waiting ?? reg.installing);
			reg.addEventListener('updatefound', () => watch(reg.installing));
			document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && reg.update().catch(() => {}));
		});
	});

	function update() {
		navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
		waitingWorker?.postMessage('update');
	}

	const names: Record<string, string> = {
		'session.save': 'Session', 'meal.save': 'Meal', 'estimate.save': 'Meal numbers', 'drink.save': 'Drink', 'daily.save': 'Daily log',
		'measurement.save': 'Measurement', 'entry.delete': 'Deletion', 'note.read': 'Note marked read', 'proposal.decide': 'Plan decision', 'settings.save': 'Settings'
	};
	const nameOf = (e: Entry) => (e.type === 'photo' ? 'Meal photo' : names[e.op.kind]);
	const link = $derived(`/login?next=${encodeURIComponent(page.url.pathname)}`);
</script>

{#if onLogin}
	{@render children()}
{:else}
	{#if store.queue.length || store.status === 'signed_out' || waitingWorker}
		<div class="bars small">
			{#if store.status === 'signed_out' && store.base}
				<a class="bar" href={link}>Signed out. Sign in to sync{store.queue.length ? ` ${store.queue.length} waiting` : ''}</a>
			{:else if store.queue.length}
				<button class={['bar', { bad: failed }]} onclick={() => (showQueue = true)} data-testid="unsynced">
					{failed ? `${failed} couldn't be saved to the server. Tap to fix` : `${store.queue.length} not synced yet${store.status === 'offline' ? ', no connection' : ''}`}
				</button>
			{/if}
			{#if waitingWorker}<button class="bar" onclick={update}>A new version is ready. Tap to update</button>{/if}
		</div>
	{/if}

	{#if store.view}
		{@render children()}
	{:else}
		<main class="solo">
			{#if !store.loaded || store.syncing || store.status === 'signed_out'}
				<p class="dim">Loading…</p>
			{:else}
				<h1>No connection</h1>
				<p>This phone hasn't loaded your data yet, so it needs signal the first time.</p>
				<button class="btn primary" onclick={() => store.sync()}>Try again</button>
			{/if}
		</main>
	{/if}

	{#if !page.url.pathname.startsWith('/session')}
		<nav aria-label="Main">
			{#each tabs as t (t.href)}
				<a href={t.href} aria-current={page.url.pathname === t.href ? 'page' : undefined}>
					<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d={t.d} /></svg>
					<span>{t.label}{#if t.href === '/coach' && unread}<i aria-label="unread"></i>{/if}</span>
				</a>
			{/each}
		</nav>
	{/if}

	{#if showQueue}
		<Sheet title="Not synced yet" onclose={() => (showQueue = false)}>
			<p class="dim">These are saved on this phone and will send by themselves when there's a connection.</p>
			<ul class="list">
				{#each store.queue as e (e.key)}
					<li class="stack">
						<div class="between">
							<span>{nameOf(e)}<br /><span class="dim small">{new Date(e.added).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</span></span>
							{#if !e.error}<span class="tag">Waiting</span>{/if}
						</div>
						{#if e.error}
							<p class="bad small">{e.error}</p>
							<div class="row">
								<button class="btn small" onclick={() => store.retry(e.key)}>Try again</button>
								<button class="btn small danger" onclick={() => store.discard(e.key)}>Throw it away</button>
							</div>
						{/if}
					</li>
				{:else}
					<li>Everything is synced.</li>
				{/each}
			</ul>
			<button class="btn primary" disabled={store.syncing} onclick={() => store.sync()}>{store.syncing ? 'Syncing…' : 'Sync now'}</button>
		</Sheet>
	{/if}
{/if}

<div class="toast" role="status" aria-live="polite">{#if store.toast}<span>{store.toast}</span>{/if}</div>

<style>
	.bars { display: grid; gap: 1px; padding-top: env(safe-area-inset-top); background: var(--soft); }
	.bar { display: block; width: 100%; min-height: 40px; padding: 0.55rem 1rem; border: 0; background: var(--soft); color: var(--ink); font-weight: 600; text-align: center; text-decoration: none; }
	.bar.bad { color: var(--bad); }
	nav { position: fixed; inset: auto 0 0; display: flex; justify-content: center; background: var(--card); border-top: 1px solid var(--line); padding-bottom: env(safe-area-inset-bottom); }
	nav a { flex: 1; max-width: 8.5rem; display: grid; justify-items: center; gap: 2px; padding: 0.5rem 0; min-height: 60px; font-size: 0.78rem; font-weight: 600; color: var(--dim); text-decoration: none; }
	nav a[aria-current] { color: var(--accent); }
	nav path { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
	nav i { display: inline-block; width: 8px; height: 8px; margin-left: 4px; border-radius: 50%; background: var(--warm); }
	.toast { position: fixed; inset: auto 0 calc(5.2rem + env(safe-area-inset-bottom)); display: grid; justify-items: center; pointer-events: none; z-index: 5; }
	.toast span { background: var(--ink); color: var(--bg); padding: 0.55rem 1.1rem; border-radius: 99px; font-weight: 600; }
</style>
