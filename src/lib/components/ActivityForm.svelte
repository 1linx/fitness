<script lang="ts">
	import { store } from '#lib/client/store.svelte.ts';
	import { localDate } from '#lib/dates.ts';
	import type { SessionType } from '#lib/types.ts';
	import Choice from './Choice.svelte';

	let { type = 'climb', date, ondone }: { type?: SessionType; date: string; ondone: () => void } = $props();
	// svelte-ignore state_referenced_locally
	let kind = $state<SessionType>(type);
	// svelte-ignore state_referenced_locally
	let day = $state(date);
	let minutes = $state<number | null>(null);
	let effort = $state<number | null>(null);
	let notes = $state('');

	async function save() {
		await store.save({
			kind: 'session.save',
			data: { id: crypto.randomUUID(), local_date: day, type: kind, status: 'done', duration_min: minutes ? Math.round(minutes) : null, effort_1_10: effort, notes: notes.trim() || null, sets: [] }
		});
		ondone();
	}
</script>

<Choice label="Activity" bind:value={kind} options={[{ value: 'climb', label: 'Climb' }, { value: 'walk', label: 'Walk' }, { value: 'other', label: 'Other' }]} />
<div class="field">How long?
	<Choice label="Minutes" bind:value={minutes} options={[20, 30, 45, 60, 90, 120].map((n) => ({ value: n, label: `${n}` }))} />
</div>
<label>Minutes<input type="number" inputmode="numeric" min="1" max="1440" bind:value={minutes} /></label>
<div class="field">How hard? (1 to 10)
	<Choice label="Effort" bind:value={effort} options={[2, 4, 6, 7, 8, 9, 10].map((n) => ({ value: n, label: `${n}` }))} />
</div>
<label>Notes (optional)<textarea bind:value={notes} rows="2" maxlength="2000"></textarea></label>
<label>Day<input type="date" bind:value={day} max={localDate()} /></label>
<button class="btn primary big" disabled={!day} onclick={save}>Save</button>
