<script lang="ts">
	import { store } from '#lib/client/store.svelte.ts';
	import { localTime } from '#lib/dates.ts';
	import type { Meal } from '#lib/types.ts';
	import Photo from './Photo.svelte';
	import Sheet from './Sheet.svelte';

	let { meal }: { meal: Meal } = $props();
	let open = $state(false);
	let mid = $state(0);
	let low = $state(0);
	let high = $state(0);
	let protein = $state(0);
	const e = $derived(meal.estimate);
	const label = $derived({ auto: 'Quick estimate', coach: "Claude's estimate", user: 'Your numbers' });

	function show() {
		({ kcal_mid: mid, kcal_low: low, kcal_high: high, protein_g: protein } = e ?? { kcal_mid: 500, kcal_low: 400, kcal_high: 600, protein_g: 20 });
		open = true;
	}
	async function save(ev: SubmitEvent) {
		ev.preventDefault();
		await store.save({
			kind: 'estimate.save',
			data: { id: crypto.randomUUID(), meal_id: meal.id, kcal_low: Math.min(low, mid), kcal_mid: mid, kcal_high: Math.max(high, mid), protein_g: protein }
		});
		open = false;
	}
	async function remove(table: 'meals' | 'meal_photos', id: string, what: string) {
		await store.save({ kind: 'entry.delete', data: { table, id } }, `${what} deleted`);
		if (table === 'meals') open = false;
	}
</script>

<button class="meal" onclick={show}>
	{#if meal.photo_ids[0]}<Photo id={meal.photo_ids[0]} />{/if}
	<span class="text">
		<strong>{meal.description || e?.items.map((i) => i.name).join(', ') || 'Meal'}</strong>
		{#if e}
			<span class="num">{e.kcal_mid} kcal <span class="dim">({e.kcal_low} to {e.kcal_high})</span>, {Math.round(e.protein_g)}g protein</span>
			<span class="dim small">{localTime(meal.eaten_at)}. {label[e.source]}</span>
		{:else}
			<span class="dim small">{localTime(meal.eaten_at)}. Waiting for estimate</span>
		{/if}
	</span>
</button>

{#if open}
	<Sheet title="Meal at {localTime(meal.eaten_at)}" onclose={() => (open = false)}>
		{#each meal.photo_ids as id (id)}
			<Photo {id} large />
			<button class="btn small danger" onclick={() => remove('meal_photos', id, 'Photo')}>Delete this photo</button>
		{/each}
		{#if meal.description}<p>{meal.description}</p>{/if}
		{#if e?.items.length}
			<ul class="list small">
				{#each e.items as i, n (n)}<li class="between"><span>{i.name}</span><span class="dim num">{i.kcal != null ? `${Math.round(i.kcal)} kcal` : ''}</span></li>{/each}
			</ul>
		{/if}
		{#if e?.assumptions}<p class="small dim">Assumed: {e.assumptions}{e.confidence ? ` (${e.confidence} confidence)` : ''}</p>{/if}
		<form class="stack" onsubmit={save}>
			<div class="pair">
				<label>Calories<input type="number" inputmode="numeric" min="0" max="10000" required bind:value={mid} /></label>
				<label>Protein (g)<input type="number" inputmode="decimal" min="0" max="1000" step="any" required bind:value={protein} /></label>
				<label>Lowest it could be<input type="number" inputmode="numeric" min="0" max="10000" required bind:value={low} /></label>
				<label>Highest<input type="number" inputmode="numeric" min="0" max="10000" required bind:value={high} /></label>
			</div>
			<p class="small dim">Once you save your own numbers, Claude can't change them.</p>
			<button class="btn primary">Save my numbers</button>
		</form>
		<button class="btn danger" onclick={() => remove('meals', meal.id, 'Meal')}>Delete meal</button>
	</Sheet>
{/if}

<style>
	.meal { display: flex; gap: 0.75rem; align-items: center; width: 100%; padding: 0; border: 0; background: none; text-align: left; }
	.text { display: grid; min-width: 0; }
	strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
