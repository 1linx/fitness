<script lang="ts">
	import { store } from '#lib/client/store.svelte.ts';
	import { drinkDate, instantFor, localDate, localTime, niceDate } from '#lib/dates.ts';
	import { drinkKcal, drinkUnits } from '#lib/food.ts';

	let { date, ondone }: { date?: string; ondone: () => void } = $props();
	// svelte-ignore state_referenced_locally
	let day = $state(date ?? drinkDate());
	let name = $state('');
	let ml = $state(330);
	let abv = $state(5);
	let kcal = $state<number | null>(null);
	const shown = $derived(kcal ?? drinkKcal(ml || 0, abv || 0));

	async function save(d: { name: string; ml: number; abv: number; kcal: number }) {
		// Keep the real time when it belongs to this day, including after midnight.
		const at = day === drinkDate() ? new Date() : instantFor(day, '20:00');
		await store.save(
			{ kind: 'drink.save', data: { id: crypto.randomUUID(), local_date: day, drunk_at: at.toISOString(), name: d.name, ml: d.ml, abv: d.abv, kcal: Math.round(d.kcal) } },
			`${d.name} saved`
		);
		ondone();
	}
</script>

<div class="presets">
	{#each store.view!.settings.drink_presets as p (p.id)}
		<button class="btn" onclick={() => save(p)}>
			<span>{p.name}<br /><span class="dim small">{drinkUnits(p.ml, p.abv).toFixed(1)} units, {p.kcal} kcal</span></span>
		</button>
	{/each}
</div>
<label>Day<input type="date" bind:value={day} max={localDate()} /></label>
{#if !date && day !== localDate() && day === drinkDate()}
	<p class="small dim">It's {localTime(new Date())}, so this counts towards {niceDate(day).toLowerCase()}.</p>
{/if}
<details>
	<summary>Something else</summary>
	<form class="stack" onsubmit={(e) => { e.preventDefault(); save({ name: name.trim() || 'Drink', ml, abv, kcal: shown }); }}>
		<label>Name<input bind:value={name} placeholder="Drink" maxlength="80" /></label>
		<div class="pair">
			<label>Size (ml)<input type="number" inputmode="decimal" min="1" max="5000" step="any" required bind:value={ml} /></label>
			<label>Strength (% ABV)<input type="number" inputmode="decimal" min="0" max="96" step="any" required bind:value={abv} /></label>
		</div>
		<label>Calories<input type="number" inputmode="numeric" min="0" max="10000" value={shown} oninput={(e) => (kcal = e.currentTarget.value === '' ? null : e.currentTarget.valueAsNumber)} /></label>
		<p class="small dim">{drinkUnits(ml || 0, abv || 0).toFixed(1)} units. The calories start from the alcohol alone, so add some for sugary drinks and beer.</p>
		<button class="btn primary">Save drink</button>
	</form>
</details>

<style>
	.presets { display: grid; grid-template-columns: 1fr 1fr; gap: 0.6rem; }
	summary { padding: 0.75rem 0; font-weight: 600; cursor: pointer; }
</style>
