<script lang="ts">
	import { store } from '#lib/client/store.svelte.ts';
	import { localDate } from '#lib/dates.ts';

	let { kind, date, ondone }: { kind: 'steps' | 'weight_kg' | 'waist_cm' | 'cigarettes'; date: string; ondone: () => void } = $props();
	const info = {
		steps: { label: 'Steps', min: 0, max: 200000, step: 1 },
		cigarettes: { label: 'Cigarettes', min: 0, max: 200, step: 1 },
		weight_kg: { label: 'Weight (kg)', min: 30, max: 300, step: 0.1 },
		waist_cm: { label: 'Waist (cm)', min: 30, max: 300, step: 0.1 }
	};
	const i = $derived(info[kind]);
	// svelte-ignore state_referenced_locally
	let day = $state(date);
	let value = $state<number | null>(null);
	const last = $derived(kind === 'weight_kg' || kind === 'waist_cm' ? store.view!.measurements.findLast((m) => m.kind === kind) : null);

	async function save(e: SubmitEvent) {
		e.preventDefault();
		if (value === null) return;
		if (kind === 'steps' || kind === 'cigarettes') await store.save({ kind: 'daily.save', data: { local_date: day, [kind]: Math.round(value) } });
		else await store.save({ kind: 'measurement.save', data: { id: crypto.randomUUID(), local_date: day, kind, value } });
		ondone();
	}
</script>

<form class="stack" onsubmit={save}>
	<!-- svelte-ignore a11y_autofocus -->
	<label>{i.label}<input type="number" inputmode="decimal" min={i.min} max={i.max} step={i.step} required autofocus bind:value placeholder={last ? String(last.value) : ''} /></label>
	<label>Day<input type="date" bind:value={day} max={localDate()} required /></label>
	<button class="btn primary big">Save</button>
</form>
