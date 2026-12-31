<script lang="ts">
	import { store } from '#lib/client/store.svelte.ts';
	import { weekProgress } from '#lib/plan.ts';
	const v = $derived(store.view!);
	const w = $derived(weekProgress(v.plan, v.settings.targets, store.today, v.sessions, v.daily));
	const rows = $derived([
		{ name: 'Strength', done: w.strength.done, of: w.strength.planned || v.settings.targets.week_strength },
		{ name: 'Climb', done: w.climb.done, of: w.climb.planned || v.settings.targets.week_climb },
		{ name: 'Walk', done: w.walk.done, of: 7 }
	]);
</script>

<section class="card" aria-label="This week">
	<div class="between"><h2>This week</h2>{#if w.minimum_met}<span class="tag good">✓ Minimum week met</span>{/if}</div>
	{#each rows as r (r.name)}
		<div class="line">
			<span>{r.name}</span>
			<span class="pips" aria-hidden="true">{#each { length: Math.max(r.of, r.done) }, i (i)}<i class={{ on: i < r.done }}></i>{/each}</span>
			<span class="num dim">{r.done} of {r.of}</span>
		</div>
	{/each}
</section>

<style>
	.line { display: grid; grid-template-columns: 5rem 1fr auto; gap: 0.6rem; align-items: center; }
	.pips { display: flex; gap: 4px; }
	i { height: 10px; flex: 1; border-radius: 5px; background: var(--soft); }
	i.on { background: var(--accent); }
	.good { background: var(--accent); color: var(--on-accent); }
</style>
