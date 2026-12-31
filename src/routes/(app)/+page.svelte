<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { store } from '#lib/client/store.svelte.ts';
	import { getKv } from '#lib/client/sync.ts';
	import ActivityForm from '#lib/components/ActivityForm.svelte';
	import CheckIn from '#lib/components/CheckIn.svelte';
	import DrinkForm from '#lib/components/DrinkForm.svelte';
	import MealForm from '#lib/components/MealForm.svelte';
	import NumberForm from '#lib/components/NumberForm.svelte';
	import Sheet from '#lib/components/Sheet.svelte';
	import WeekCard from '#lib/components/WeekCard.svelte';
	import { addDays, diffDays, niceDate } from '#lib/dates.ts';
	import { dayFood, weightAverage } from '#lib/food.ts';
	import { planWeek, plannedFor, SESSION_LABELS, weekRule, type PlanItem } from '#lib/plan.ts';
	import type { SessionType } from '#lib/types.ts';

	type Add = 'meal' | 'drink' | 'steps' | 'weight_kg' | 'waist_cm' | 'cigarettes' | 'climb' | 'walk';
	const TITLES: Record<Add, string> = { meal: 'Log a meal', drink: 'Log a drink', steps: 'Steps', weight_kg: 'Weight', waist_cm: 'Waist', cigarettes: 'Cigarettes', climb: 'Log a session', walk: 'Log a session' };

	const wanted = page.url.searchParams.get('add') as Add | null;
	let adding = $state<Add | null>(wanted && wanted in TITLES ? wanted : null);
	let draft = $state<{ session: { type: SessionType } } | null>(null);
	getKv<{ session: { type: SessionType } }>('draft').then((d) => (draft = d ?? null));

	const v = $derived(store.view!);
	const today = $derived(store.today);
	const week = $derived(planWeek(v.plan, today));
	const rule = $derived(weekRule(v.plan, week));
	const planned = $derived(plannedFor(v.plan, today));
	const done = $derived(v.sessions.filter((s) => s.local_date === today));
	const food = $derived(dayFood(today, v.meals, v.drinks, v.daily));
	const note = $derived(v.notes.find((n) => !n.read_at && n.kind !== 'context'));
	const proposals = $derived(v.proposals.filter((p) => p.status === 'pending').length);
	const weight = $derived(weightAverage(today, addDays(today, -7), v.measurements));
	const light = $derived(weight.readings >= 3 && weight.kg! < v.settings.targets.weight_min_kg);
	const isDone = (i: PlanItem) =>
		i.type === 'checkin' ? !!v.daily.find((d) => d.local_date === today)?.energy : done.some((s) => s.type === i.type);
	const steps = $derived(v.daily.find((d) => d.local_date === today)?.steps);

	function close() {
		adding = null;
		if (page.url.search) goto('/', { replace: true });
	}
</script>

<svelte:head><title>Today</title></svelte:head>

<main>
	<header>
		<p class="dim">{new Date(`${today}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}</p>
		<h1>
			{#if week === 0}{diffDays(today, v.plan.start_date)} days until week 1{:else if week === null}Plan finished{:else}Week {week} of {v.plan.weeks}{/if}
		</h1>
		{#if rule}<p>{rule.focus}</p>{/if}
	</header>

	{#if note}
		<section class="card">
			<h2>From Claude</h2>
			<p class="body">{note.body}</p>
			<button class="btn small" onclick={() => store.save({ kind: 'note.read', data: { id: note.id } }, '')}>Got it</button>
		</section>
	{/if}
	{#if proposals}<a class="btn" href="/coach">{proposals === 1 ? 'Claude has suggested a plan change' : `Claude has suggested ${proposals} plan changes`}</a>{/if}
	{#if light}
		<section class="card"><p><strong>Your average weight is {weight.kg}kg, under your {v.settings.targets.weight_min_kg}kg floor.</strong> Eat a bit more this week: an extra snack or a bigger portion each day.</p></section>
	{/if}

	<section class="card">
		<h2>{planned.length ? 'Planned today' : 'Nothing planned today'}</h2>
		{#if draft}
			<a class="btn primary big" href="/session/{draft.session.type}">Carry on with {SESSION_LABELS[draft.session.type]}</a>
		{/if}
		{#each planned as item (item.key)}
			<div class="between">
				<strong>{item.label}</strong>
				{#if isDone(item)}
					<span class="tag">✓ Done</span>
				{:else if item.type === 'strength_a' || item.type === 'strength_b' || item.type === 'test'}
					{#if !draft}<a class="btn primary" href="/session/{item.type}">Start</a>{/if}
				{:else if item.type === 'climb' || item.type === 'walk'}
					<button class="btn small" onclick={() => (adding = item.type as Add)}>Log it</button>
				{:else if item.type === 'checkin'}
					<span class="dim small">Ask Claude how your week went</span>
				{/if}
			</div>
		{/each}
		{#if !draft}
			<details class="small">
				<summary>Do a different session</summary>
				<div class="row">
					{#each ['strength_a', 'strength_b', 'test'] as const as t (t)}<a class="btn small" href="/session/{t}">{SESSION_LABELS[t]}</a>{/each}
				</div>
			</details>
		{/if}
	</section>

	<section class="quick" aria-label="Quick add">
		<button class="btn primary wide" onclick={() => (adding = 'meal')}>Meal</button>
		<button class="btn primary wide" onclick={() => (adding = 'drink')}>Drink</button>
		<button class="btn" onclick={() => (adding = 'steps')}>Steps</button>
		<button class="btn" onclick={() => (adding = 'weight_kg')}>Weight</button>
		<button class="btn" onclick={() => (adding = 'climb')}>Climb</button>
		<button class="btn" onclick={() => (adding = 'waist_cm')}>Waist</button>
		<button class="btn" onclick={() => (adding = 'walk')}>Walk</button>
		{#if v.settings.track_cigarettes}<button class="btn" onclick={() => (adding = 'cigarettes')}>Cigarettes</button>{/if}
	</section>

	<CheckIn date={today} />

	<section class="card">
		<div class="between"><h2>Logged today</h2><a href="/day/{today}">See all</a></div>
		<dl class="num">
			<div><dt>Calories</dt><dd>{food.kcal.toLocaleString('en-GB')} <span class="dim">of {v.settings.targets.kcal.toLocaleString('en-GB')}</span></dd></div>
			<div><dt>Protein</dt><dd>{food.protein_g}g <span class="dim">of {v.settings.targets.protein_min_g} to {v.settings.targets.protein_max_g}g</span></dd></div>
			<div><dt>Alcohol</dt><dd>{food.units} units</dd></div>
			<div><dt>Steps</dt><dd>{steps?.toLocaleString('en-GB') ?? 'Not logged'}</dd></div>
		</dl>
		{#if food.waiting}<p class="small dim">{food.waiting} {food.waiting === 1 ? 'meal is' : 'meals are'} waiting for an estimate, so the food figures will go up.</p>{/if}
	</section>

	<WeekCard />
	<a class="btn ghost" href="/day/{addDays(today, -1)}">Fill in yesterday</a>
</main>

{#if adding}
	<Sheet title={TITLES[adding]} onclose={close}>
		{#if adding === 'meal'}<MealForm date={today} ondone={close} />
		{:else if adding === 'drink'}<DrinkForm ondone={close} />
		{:else if adding === 'climb' || adding === 'walk'}<ActivityForm type={adding} date={today} ondone={close} />
		{:else}<NumberForm kind={adding} date={today} ondone={close} />{/if}
	</Sheet>
{/if}

<style>
	.quick { display: grid; grid-template-columns: repeat(6, 1fr); gap: 0.6rem; }
	.quick .btn { grid-column: span 2; padding-inline: 0.4rem; }
	.quick .wide { grid-column: span 3; min-height: 64px; font-size: 1.1rem; }
	.body { white-space: pre-wrap; overflow-wrap: anywhere; }
	dl { margin: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
	dt { color: var(--dim); font-size: 0.85rem; }
	dd { margin: 0; font-weight: 650; }
	dd span { font-weight: 400; font-size: 0.85rem; }
	summary { cursor: pointer; padding: 0.4rem 0; color: var(--dim); }
</style>
