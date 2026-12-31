<script lang="ts">
	import { page } from '$app/state';
	import { store } from '#lib/client/store.svelte.ts';
	import ActivityForm from '#lib/components/ActivityForm.svelte';
	import CheckIn from '#lib/components/CheckIn.svelte';
	import DrinkForm from '#lib/components/DrinkForm.svelte';
	import MealCard from '#lib/components/MealCard.svelte';
	import MealForm from '#lib/components/MealForm.svelte';
	import NumberForm from '#lib/components/NumberForm.svelte';
	import Sheet from '#lib/components/Sheet.svelte';
	import { addDays, isDate, localTime, niceDate } from '#lib/dates.ts';
	import { dayFood } from '#lib/food.ts';
	import { findExercise, SESSION_LABELS } from '#lib/plan.ts';
	import type { DeletableTable, Session } from '#lib/types.ts';

	const date = $derived(isDate(page.params.date ?? '') ? page.params.date! : store.today);
	const v = $derived(store.view!);
	const at = <T extends { local_date: string }>(rows: T[]) => rows.filter((r) => r.local_date === date);
	const meals = $derived(at(v.meals).sort((a, b) => a.eaten_at.localeCompare(b.eaten_at)));
	const drinks = $derived(at(v.drinks));
	const sessions = $derived(at(v.sessions));
	const measures = $derived(at(v.measurements));
	const daily = $derived(at(v.daily)[0]);
	const food = $derived(dayFood(date, v.meals, v.drinks, v.daily));
	type Add = 'meal' | 'drink' | 'activity' | 'steps' | 'weight_kg' | 'waist_cm' | 'cigarettes';
	let adding = $state<Add | null>(null);
	const close = () => (adding = null);
	const remove = (table: DeletableTable, id: string) => store.save({ kind: 'entry.delete', data: { table, id } }, 'Deleted');

	function lines(s: Session) {
		const by = Map.groupBy([...s.sets].sort((a, b) => a.set_no - b.set_no), (x) => x.exercise_slug);
		return [...by].map(([slug, sets]) => `${findExercise(v.plan, slug).name}: ${sets.map((x) => (x.seconds != null ? `${x.seconds}s` : x.reps)).join(', ')}`);
	}
</script>

<svelte:head><title>{niceDate(date, store.today)}</title></svelte:head>
<main>
	<header class="between">
		<a class="btn small" href="/day/{addDays(date, -1)}" aria-label="Day before">←</a>
		<h1>{niceDate(date, store.today)}</h1>
		{#if date < store.today}<a class="btn small" href="/day/{addDays(date, 1)}" aria-label="Day after">→</a>{:else}<span class="gap"></span>{/if}
	</header>
	<label class="visually">Go to a date<input type="date" value={date} max={store.today} onchange={(e) => isDate(e.currentTarget.value) && (location.href = `/day/${e.currentTarget.value}`)} /></label>

	<section class="card">
		<div class="between"><h2>Food</h2><button class="btn small" onclick={() => (adding = 'meal')}>Add meal</button></div>
		<ul class="list">{#each meals as meal (meal.id)}<li><MealCard {meal} /></li>{:else}<li class="dim">No meals logged.</li>{/each}</ul>
		<div class="between"><h2>Drinks</h2><button class="btn small" onclick={() => (adding = 'drink')}>Add drink</button></div>
		<ul class="list">
			{#each drinks as d (d.id)}
				<li class="between"><span>{d.name}<br /><span class="dim small num">{localTime(d.drunk_at)}. {d.units.toFixed(1)} units, {d.kcal} kcal</span></span><button class="btn small danger" onclick={() => remove('drinks', d.id)}>Delete</button></li>
			{:else}<li class="dim">No drinks logged.</li>{/each}
		</ul>
		<p class="num"><strong>{food.kcal.toLocaleString('en-GB')} kcal, {food.protein_g}g protein, {food.units} units</strong></p>
		<label class="check">
			<input type="checkbox" checked={daily?.fully_logged ?? false} onchange={(e) => store.save({ kind: 'daily.save', data: { local_date: date, fully_logged: e.currentTarget.checked } }, '')} />
			<span>I logged everything today<br /><span class="dim small">Only these days count towards your averages{daily?.fully_logged && food.waiting ? `. This one will once ${food.waiting === 1 ? 'its last meal has' : 'its meals have'} an estimate` : ''}</span></span>
		</label>
	</section>

	<section class="card">
		<div class="between"><h2>Training</h2><button class="btn small" onclick={() => (adding = 'activity')}>Add</button></div>
		<ul class="list">
			{#each sessions as s (s.id)}
				<li class="between">
					<span>
						<strong>{SESSION_LABELS[s.type]}</strong>{#if s.status === 'partial'}&nbsp;<span class="tag">Part done</span>{/if}
						{#each lines(s) as l, i (i)}<br /><span class="small num">{l}</span>{/each}
						<br /><span class="dim small">{[s.duration_min && `${s.duration_min} min`, s.effort_1_10 && `effort ${s.effort_1_10}`, s.notes].filter(Boolean).join(', ')}</span>
					</span>
					<button class="btn small danger" onclick={() => remove('sessions', s.id)}>Delete</button>
				</li>
			{:else}<li class="dim">No training logged.</li>{/each}
		</ul>
	</section>

	<section class="card">
		<h2>Steps and measurements</h2>
		<ul class="list">
			<li class="between"><span>Steps: <strong class="num">{daily?.steps?.toLocaleString('en-GB') ?? 'not logged'}</strong></span><button class="btn small" onclick={() => (adding = 'steps')}>{daily?.steps == null ? 'Add' : 'Change'}</button></li>
			{#if v.settings.track_cigarettes}<li class="between"><span>Cigarettes: <strong class="num">{daily?.cigarettes ?? 'not logged'}</strong></span><button class="btn small" onclick={() => (adding = 'cigarettes')}>Set</button></li>{/if}
			{#each measures as m (m.id)}
				<li class="between"><span>{m.kind === 'weight_kg' ? 'Weight' : 'Waist'}: <strong class="num">{m.value}{m.kind === 'weight_kg' ? 'kg' : 'cm'}</strong></span><button class="btn small danger" onclick={() => remove('measurements', m.id)}>Delete</button></li>
			{/each}
		</ul>
		<div class="row"><button class="btn small" onclick={() => (adding = 'weight_kg')}>Add weight</button><button class="btn small" onclick={() => (adding = 'waist_cm')}>Add waist</button></div>
	</section>
	{#key date}<CheckIn {date} />{/key}
</main>

{#if adding}
	<Sheet title="Add to {niceDate(date, store.today).toLowerCase()}" onclose={close}>
		{#if adding === 'meal'}<MealForm {date} ondone={close} />
		{:else if adding === 'drink'}<DrinkForm {date} ondone={close} />
		{:else if adding === 'activity'}<ActivityForm {date} ondone={close} />
		{:else}<NumberForm kind={adding} {date} ondone={close} />{/if}
	</Sheet>
{/if}

<style>
	h1 { font-size: 1.4rem; }
	.gap { width: 3rem; }
</style>
