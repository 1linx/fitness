<script lang="ts">
	import { shrink } from '#lib/client/photo.ts';
	import { store } from '#lib/client/store.svelte.ts';
	import { instantFor, localDate, localTime, niceDate } from '#lib/dates.ts';
	import type { Meal } from '#lib/types.ts';

	let { date, ondone }: { date: string; ondone: () => void } = $props();
	let photos = $state.raw<{ id: string; data: ArrayBuffer; url: string }[]>([]);
	let description = $state('');
	// svelte-ignore state_referenced_locally
	let day = $state(date);
	let time = $state(localTime(new Date()));
	let busy = $state(false);
	let problem = $state('');

	const recent = $derived.by(() => {
		const seen = new Set<string>();
		return [...(store.view?.meals ?? [])]
			.sort((a, b) => b.eaten_at.localeCompare(a.eaten_at))
			.filter((m) => {
				const k = (m.description || m.estimate?.items.map((i) => i.name).join(', ') || '').toLowerCase();
				if (!m.estimate || !k || seen.has(k)) return false;
				return seen.add(k);
			})
			.slice(0, 8);
	});
	const nameOf = (m: Meal) => m.description || m.estimate!.items.map((i) => i.name).join(', ');

	async function pick(e: Event & { currentTarget: HTMLInputElement }) {
		const files = [...(e.currentTarget.files ?? [])].slice(0, 6 - photos.length);
		e.currentTarget.value = '';
		busy = true;
		problem = '';
		for (const f of files) {
			try {
				const data = await shrink(f);
				photos = [...photos, { id: crypto.randomUUID(), data, url: URL.createObjectURL(new Blob([data], { type: 'image/jpeg' })) }];
			} catch {
				problem = "One of those photos couldn't be read. Try another.";
			}
		}
		busy = false;
	}

	async function save(copy?: Meal) {
		if (!copy && !photos.length && !description.trim()) return void (problem = 'Add a photo or a few words first.');
		busy = true;
		await store.save(
			{
				kind: 'meal.save',
				data: {
					id: crypto.randomUUID(),
					local_date: day,
					eaten_at: instantFor(day, time).toISOString(),
					description: (copy ? nameOf(copy) : description.trim()) || null,
					photos_expected: copy ? 0 : photos.length,
					copy_from: copy?.id
				}
			},
			'Meal saved',
			copy ? [] : photos.map(({ id, data }) => ({ id, data }))
		);
		photos.forEach((p) => URL.revokeObjectURL(p.url));
		ondone();
	}
</script>

<div class="row">
	<label class="btn">Take photo<input type="file" accept="image/*" capture="environment" onchange={pick} hidden /></label>
	<label class="btn">Choose photos<input type="file" accept="image/*" multiple onchange={pick} hidden data-testid="gallery" /></label>
</div>
{#if photos.length}
	<div class="row">
		{#each photos as p (p.id)}
			<button type="button" class="thumb" onclick={() => (photos = photos.filter((x) => x !== p))} aria-label="Remove this photo">
				<img src={p.url} alt="" /><span aria-hidden="true">×</span>
			</button>
		{/each}
	</div>
{/if}
<label>Anything Claude should know? (optional)
	<textarea bind:value={description} placeholder="Half portion, cooked in butter" rows="2"></textarea>
</label>
<div class="pair">
	<label>Day<input type="date" bind:value={day} max={localDate()} /></label>
	<label>Time<input type="time" bind:value={time} /></label>
</div>
{#if problem}<p class="bad" role="alert">{problem}</p>{/if}
<button class="btn primary big" disabled={busy || !day || !time} onclick={() => save()}>Save meal</button>

{#if recent.length}
	<h3>Repeat a recent meal</h3>
	<ul class="list">
		{#each recent as m (m.id)}
			<li class="between">
				<span class="name">{nameOf(m)}<br /><span class="dim small">{m.estimate!.kcal_mid} kcal, {niceDate(m.local_date)}</span></span>
				<button class="btn small" disabled={busy} onclick={() => save(m)}>Repeat</button>
			</li>
		{/each}
	</ul>
{/if}

<style>
	.thumb { position: relative; border: 0; padding: 0; background: none; }
	.thumb img { width: 84px; height: 84px; object-fit: cover; border-radius: 12px; display: block; }
	.thumb span { position: absolute; top: 4px; right: 4px; width: 24px; height: 24px; line-height: 22px; border-radius: 50%; background: #000a; color: #fff; }
	.name { min-width: 0; overflow-wrap: anywhere; }
</style>
