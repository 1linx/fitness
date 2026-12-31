<script lang="ts">
	import { store } from '#lib/client/store.svelte.ts';
	import Choice from './Choice.svelte';
	let { date }: { date: string } = $props();
	const d = $derived(store.view!.daily.find((x) => x.local_date === date));
	const rows = [
		{ key: 'sleep', name: 'Sleep', low: 'bad', high: 'great' },
		{ key: 'energy', name: 'Energy', low: 'flat', high: 'full' },
		{ key: 'soreness', name: 'Soreness', low: 'none', high: 'very' }
	] as const;
	const five = [1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }));
	const set = (data: Record<string, unknown>) => store.save({ kind: 'daily.save', data: { local_date: date, ...data } }, '');
</script>

<section class="card">
	<h2>Check-in</h2>
	{#each rows as r (r.key)}
		<div class="line">
			<span><strong>{r.name}</strong><br /><span class="dim small">1 {r.low}, 5 {r.high}</span></span>
			<Choice label={r.name} value={d?.[r.key] ?? null} options={five} onpick={(v) => set({ [r.key]: v })} />
		</div>
	{/each}
	<input aria-label="Note" placeholder="Note (optional)" maxlength="2000" value={d?.note ?? ''} onchange={(e) => set({ note: e.currentTarget.value.trim() || null })} />
</section>

<style>
	.line { display: grid; grid-template-columns: 6.5rem 1fr; align-items: center; gap: 0.5rem; }
</style>
