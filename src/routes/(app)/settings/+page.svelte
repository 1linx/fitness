<script lang="ts">
	import { store } from '#lib/client/store.svelte.ts';
	import { drinkUnits } from '#lib/food.ts';
	import type { DrinkPreset, Settings, Targets } from '#lib/types.ts';

	type Connection = { id: string; name: string; created_at: string; last_used_at: string | null };
	const v = $derived(store.view!);
	let targets = $state<Targets>({ ...store.view!.settings.targets });
	let presets = $state<DrinkPreset[]>(store.view!.settings.drink_presets.map((p) => ({ ...p })));
	let conn = $state<{ connector_url: string; connections: Connection[] } | null>(null);
	let connProblem = $state(false);
	let copied = $state(false);

	const fields: [keyof Targets, string][] = [
		['kcal', 'Calories a day, drinks included'], ['height_cm', 'Height (cm)'],
		['protein_min_g', 'Protein from (g)'], ['protein_max_g', 'Protein to (g)'],
		['weight_min_kg', 'Weight from (kg)'], ['weight_max_kg', 'Weight to (kg)'],
		['week_strength', 'Strength a week'], ['week_climb', 'Climbs a week'],
		['min_week_strength', 'Minimum strength'], ['min_week_climb', 'Minimum climbs'],
		['walk_steps', 'Steps that count as a walk']
	];
	const save = (data: Partial<Settings>, message = 'Saved') => store.save({ kind: 'settings.save', data }, message);

	async function load() {
		try {
			const res = await fetch('/api/connections');
			if (!res.ok) throw 0;
			conn = await res.json();
			connProblem = false;
		} catch {
			connProblem = true;
		}
	}
	load();
	async function revoke(id: string) {
		const res = await fetch(`/api/connections/${id}`, { method: 'DELETE' }).catch(() => null);
		store.say(res?.ok ? 'Disconnected' : "That didn't work. Check your connection");
		load();
	}
	async function copy() {
		await navigator.clipboard.writeText(conn!.connector_url);
		copied = true;
	}
	function signOut() {
		if (store.queue.length) return store.say(`Sync first: ${store.queue.length} not sent yet`);
		store.signOut().catch(() => store.say('You need a connection to sign out'));
	}
	const when = (s: string) => new Date(s).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/London' });
</script>

<svelte:head><title>Settings</title></svelte:head>
<main>
	<h1>Settings</h1>

	<section class="card">
		<h2>Claude</h2>
		{#if conn}
			{#each conn.connections as c (c.id)}
				<div class="between">
					<span><strong>{c.name}</strong><br /><span class="dim small">{c.last_used_at ? `Last used ${when(c.last_used_at)}` : `Connected ${when(c.created_at)}`}</span></span>
					<button class="btn small danger" onclick={() => revoke(c.id)}>Revoke</button>
				</div>
			{:else}<p>Not connected. In Claude on the web, add a custom connector with this address:</p>{/each}
			<div class="between"><code>{conn.connector_url}</code><button class="btn small" onclick={copy}>{copied ? 'Copied' : 'Copy'}</button></div>
		{:else}<p class="dim">{connProblem ? 'Connections need signal to show.' : 'Loading…'}</p>{/if}
	</section>

	<form class="card" onsubmit={(e) => { e.preventDefault(); save({ targets: $state.snapshot(targets) }); }}>
		<h2>Targets</h2>
		<div class="pair ends">
			{#each fields as [key, label] (key)}<label>{label}<input type="number" inputmode="decimal" step="any" min="0" required bind:value={targets[key]} /></label>{/each}
		</div>
		<button class="btn primary">Save targets</button>
	</form>

	<form class="card" onsubmit={(e) => { e.preventDefault(); save({ drink_presets: $state.snapshot(presets).map((p) => ({ ...p, kcal: Math.round(p.kcal) })) }); }}>
		<h2>Drink presets</h2>
		{#each presets as p, i (p.id)}
			<fieldset>
				<legend class="small dim">{p.name || 'New drink'}, {drinkUnits(p.ml || 0, p.abv || 0).toFixed(1)} units</legend>
				<label class="full">Name<input required maxlength="80" bind:value={p.name} /></label>
				<label>ml<input type="number" inputmode="decimal" step="any" min="1" max="5000" required bind:value={p.ml} /></label>
				<label>% ABV<input type="number" inputmode="decimal" step="any" min="0" max="96" required bind:value={p.abv} /></label>
				<label>kcal<input type="number" inputmode="numeric" min="0" max="10000" required bind:value={p.kcal} /></label>
				<button type="button" class="btn small danger" onclick={() => presets.splice(i, 1)}>Remove</button>
			</fieldset>
		{/each}
		<div class="row">
			<button type="button" class="btn" onclick={() => presets.push({ id: crypto.randomUUID(), name: '', ml: 330, abv: 5, kcal: 140 })}>Add a drink</button>
			<button class="btn primary">Save presets</button>
		</div>
	</form>

	<section class="card">
		<h2>Tracking</h2>
		<label class="check"><input type="checkbox" checked={v.settings.track_cigarettes} onchange={(e) => save({ track_cigarettes: e.currentTarget.checked })} />Count cigarettes</label>
		{#if v.instant.available}
			<label class="check">
				<input type="checkbox" checked={v.settings.instant_estimates} onchange={(e) => save({ instant_estimates: e.currentTarget.checked })} />
				<span>Instant meal estimates<br /><span class="dim small">Sends meal photos and descriptions to the Claude API. ${v.instant.month_usd.toFixed(2)} of ${v.instant.cap_usd.toFixed(2)} used this month</span></span>
			</label>
		{/if}
	</section>

	<section class="card">
		<h2>Your data</h2>
		<p>To delete an entry or a photo, open its day. <a href="/day/{store.today}">Go to today</a></p>
		<a class="btn" href="/api/export" download>Export everything</a>
		<button class="btn danger" onclick={signOut}>Sign out</button>
	</section>
</main>

<style>
	code { overflow-wrap: anywhere; min-width: 0; }
	.ends { align-items: end; }
	fieldset { border: 0; border-top: 1px solid var(--line); margin: 0; padding: 0.5rem 0 0; display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.6rem; min-width: 0; }
	legend { float: left; width: 100%; padding: 0; }
	.full { grid-column: 1 / -1; }
	fieldset .btn { justify-self: start; }
</style>
