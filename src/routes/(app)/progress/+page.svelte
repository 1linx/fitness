<script lang="ts">
	import { store } from '#lib/client/store.svelte.ts';
	import { getKv, setKv } from '#lib/client/sync.ts';
	import Chart from '#lib/components/Chart.svelte';
	import Choice from '#lib/components/Choice.svelte';
	import WeekCard from '#lib/components/WeekCard.svelte';
	import type { Progress } from '#lib/server/services/read.ts';

	let weeks = $state<number | null>(12);
	let data = $state.raw<Progress | null>(null);
	let stale = $state(false);

	$effect(() => {
		const key = `progress:${weeks}`;
		let gone = false;
		(async () => {
			const cached = await getKv<Progress>(key);
			if (cached && !gone) data = cached;
			try {
				const res = await fetch(`/api/progress?weeks=${weeks}`);
				if (!res.ok) throw 0;
				const fresh = await res.json();
				await setKv(key, fresh);
				if (!gone) { data = fresh; stale = false; }
			} catch {
				if (!gone) stale = true;
			}
		})();
		return () => (gone = true);
	});
	const t = $derived(data?.targets);
	const week = <T,>(f: (w: Progress['weekly'][number]) => T) => data!.weekly.map((w) => ({ date: w.week, value: f(w) }));
</script>

<svelte:head><title>Progress</title></svelte:head>
<main>
	<h1>Progress</h1>
	<Choice label="Period" bind:value={weeks} options={[{ value: 4, label: '4 weeks' }, { value: 12, label: '12 weeks' }, { value: 26, label: '6 months' }]} />
	{#if stale}<p class="dim small">{data ? 'No connection, so these are the last figures this phone saw.' : 'No connection. Charts need signal the first time.'}</p>{/if}
	<WeekCard />
	{#if data && t}
		<Chart title="Weight" valueName="7-day average" unit="kg" digits={1} points={data.weight.map((p) => ({ date: p.date, value: p.average, faint: p.value }))}
			refs={data.weight.length ? [{ value: t.weight_max_kg, label: 'Top of range' }, { value: t.weight_min_kg, label: 'Bottom of range' }] : []} />
		<Chart title="Waist" unit="cm" digits={1} points={data.waist} />
		<Chart title="Strength and climbing sessions a week" valueName="Done" kind="bar"
			points={data.weekly.map((w) => ({ date: w.week, value: w.strength.done + w.climb.done, target: w.strength.planned + w.climb.planned }))} />
		<Chart title="Pull-ups, best set" valueName="Reps" zero points={data.pull_ups} />
		<Chart title="Press-ups, best set" valueName="Reps" zero points={data.press_ups} />
		<Chart title="Steps a day" valueName="Steps" zero points={data.steps} />
		<Chart title="Alcohol units a week" valueName="Units" kind="bar" digits={1} points={week((w) => w.units)} />
		<Chart title="Protein a day" valueName="Average" unit="g" kind="bar" note="Average over the days you marked as fully logged." points={week((w) => w.protein_g)} refs={[{ value: t.protein_min_g, label: 'Target' }]} />
	{/if}
</main>
