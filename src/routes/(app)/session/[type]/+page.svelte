<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { store } from '#lib/client/store.svelte.ts';
	import { delKv, getKv, setKv } from '#lib/client/sync.ts';
	import Choice from '#lib/components/Choice.svelte';
	import Sheet from '#lib/components/Sheet.svelte';
	import Stepper from '#lib/components/Stepper.svelte';
	import { niceDate } from '#lib/dates.ts';
	import { ladderStep, lastTime, prefill, progression, SESSION_LABELS, sessionSteps, swapChoices, type Step } from '#lib/plan.ts';
	import type { Session, SessionType, SetRow, Variant } from '#lib/types.ts';

	type Draft = { session: Session; steps: Step[]; index: number; variants: Record<string, Variant>; started: number; rest: { until: number; total: number } | null; stopwatch: number | null };

	let d = $state<Draft | null>(null);
	let now = $state(Date.now());
	let value = $state(8);
	let kg = $state(0);
	let showKg = $state(false);
	let swapping = $state(false);
	let editing = $state<string | null>(null);
	let effort = $state<number | null>(null);
	let notes = $state('');

	const v = $derived(store.view!);
	const step = $derived(d?.steps[d.index]);
	const ex = $derived(step?.exercise);
	const mine = $derived(d && ex ? d.session.sets.filter((s) => s.exercise_slug === ex.slug) : []);
	const variant = $derived<Variant>((ex && d?.variants[ex.slug]) || 'main');
	const last = $derived(ex && d ? lastTime(v.sessions, ex.slug, d.session.id) : null);
	const ladder = $derived(ex ? ladderStep(v.plan, ex, v.bests) : null);
	const up = $derived(ex && d && !step?.test ? progression(ex, v.sessions, v.settings.variants[ex.slug] ?? 'main', d.session.id) : null);
	const total = $derived(d?.steps.reduce((n, s) => n + s.sets, 0) ?? 0);
	const complete = $derived(!!d && d.steps.every((s) => d!.session.sets.filter((x) => x.exercise_slug === s.exercise.slug).length >= s.sets));
	const restLeft = $derived(d?.rest ? Math.ceil((d.rest.until - now) / 1000) : 0);
	const range = $derived(step?.test ? (step.cap ? `Best effort, stop at ${step.cap}` : 'Best effort') : ex?.reps ? `${ex.reps[0]} to ${ex.reps[1]} reps` : ex?.seconds ? `${ex.seconds[0]} to ${ex.seconds[1]} seconds` : '');
	const how = $derived(variant === 'easier' ? ex?.easier : variant === 'harder' ? ex?.harder : null);

	const keep = () => (d ? setKv('draft', $state.snapshot(d)) : undefined);

	onMount(() => {
		let lock: WakeLockSentinel | null = null;
		const wake = async () => {
			if (document.visibilityState === 'visible') lock = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null;
		};
		wake();
		document.addEventListener('visibilitychange', wake);
		let buzzed = 0;
		const timer = setInterval(() => {
			now = Date.now();
			if (d?.rest && now >= d.rest.until && buzzed !== d.rest.until) {
				buzzed = d.rest.until;
				if (now - d.rest.until < 3000) navigator.vibrate?.([200, 100, 200]);
				d.rest = null;
				keep();
			}
		}, 250);
		(async () => {
			const saved = await getKv<Draft>('draft');
			if (saved) d = saved;
			else {
				const asked = page.params.type as SessionType;
				const type = ['strength_a', 'strength_b', 'test'].includes(asked) ? asked : 'strength_a';
				d = {
					session: { id: crypto.randomUUID(), local_date: store.today, type, status: 'partial', duration_min: null, effort_1_10: null, notes: null, sets: [] },
					steps: sessionSteps(v.plan, type, store.today),
					index: 0,
					variants: type === 'test' ? {} : { ...v.settings.variants },
					started: Date.now(),
					rest: null,
					stopwatch: null
				};
			}
			fill();
		})();
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', wake);
			lock?.release();
		};
	});

	function fill() {
		if (!step || !ex) return;
		editing = null;
		value = prefill(v.plan, step, variant, mine.length + 1, last, v.bests);
		kg = mine.at(-1)?.added_kg ?? last?.sets.filter((s) => s.variant === variant).at(-1)?.added_kg ?? 0;
		showKg = kg > 0;
	}

	function go(i: number) {
		if (!d) return;
		d.index = i;
		d.stopwatch = null;
		untrack(fill);
		keep();
		scrollTo(0, 0);
	}

	/** Saved after every set, so a flat battery loses nothing. */
	async function sync() {
		if (!d) return;
		d.session.status = complete ? 'done' : 'partial';
		await keep();
		if (d.session.sets.length) await store.save({ kind: 'session.save', data: $state.snapshot(d.session) }, '');
	}

	async function logSet() {
		if (!d || !step || !ex) return;
		const n = Math.max(0, Math.round(value || 0));
		const amounts = { reps: step.timed ? null : n, seconds: step.timed ? n : null, added_kg: showKg && kg > 0 ? kg : null, variant };
		d.stopwatch = null;
		if (editing) {
			Object.assign(d.session.sets.find((s) => s.id === editing)!, amounts);
		} else {
			const set: SetRow = { id: crypto.randomUUID(), exercise_slug: ex.slug, set_no: mine.length + 1, reps_in_reserve: mine.at(-1)?.reps_in_reserve ?? null, ...amounts };
			d.session.sets.push(set);
			const secs = v.plan.rest_seconds[ex.slug] ?? v.plan.rest_seconds.default;
			d.rest = { until: Date.now() + secs * 1000, total: secs };
			now = Date.now();
		}
		fill();
		await sync();
	}

	function edit(s: SetRow) {
		editing = s.id;
		value = s.seconds ?? s.reps ?? 0;
		kg = s.added_kg ?? 0;
		showKg = kg > 0;
	}
	async function removeSet() {
		if (!d) return;
		d.session.sets = d.session.sets.filter((s) => s.id !== editing);
		mine.forEach((s, i) => (s.set_no = i + 1));
		fill();
		await sync();
	}
	function pickVariant(x: Variant) {
		if (!d || !ex) return;
		d.variants[ex.slug] = x;
		fill();
		keep();
	}
	async function moveUp(to: Variant) {
		pickVariant(to);
		value = (step?.timed ? ex?.seconds?.[0] : ex?.reps?.[0]) ?? value;
		await store.save({ kind: 'settings.save', data: { variants: { ...v.settings.variants, [ex!.slug]: to } } }, 'Moved up');
	}
	async function setReserve(n: number) {
		mine.forEach((s) => (s.reps_in_reserve = n));
		await sync();
	}
	function watch() {
		if (!d) return;
		if (d.stopwatch) {
			value = Math.round((Date.now() - d.stopwatch) / 1000);
			d.stopwatch = null;
		} else {
			d.rest = null;
			d.stopwatch = now = Date.now();
		}
		keep();
	}
	function swap(slug: string) {
		if (!d || !step) return;
		const to = swapChoices(v.plan).find((e) => e.slug === slug)!;
		d.steps[d.index] = { ...step, exercise: to, timed: !!to.seconds };
		swapping = false;
		fill();
		keep();
	}
	async function finish() {
		if (!d) return;
		if (d.session.sets.length) {
			Object.assign(d.session, {
				status: complete ? 'done' : 'partial',
				duration_min: Math.min(300, Math.max(1, Math.round((Date.now() - d.started) / 60_000))),
				effort_1_10: effort,
				notes: notes.trim() || null
			});
			await store.save({ kind: 'session.save', data: $state.snapshot(d.session) }, 'Session saved');
		}
		await delKv('draft');
		goto('/', { replace: true });
	}
	const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s % 60)).padStart(2, '0')}`;
	const show = (s: SetRow) => (s.seconds != null ? `${s.seconds}s` : `${s.reps}`) + (s.added_kg ? ` +${s.added_kg}kg` : '');
</script>

<svelte:head><title>{d ? SESSION_LABELS[d.session.type] : 'Session'}</title></svelte:head>

{#if d}
	<main>
		<header class="between">
			<a class="btn small" href="/">Pause</a>
			<strong>{SESSION_LABELS[d.session.type]}</strong>
			<button class="btn small" onclick={() => go(d!.steps.length)}>Finish</button>
		</header>
		<div class="bar" role="progressbar" aria-label="Sets done" aria-valuenow={d.session.sets.length} aria-valuemax={total}><i style:width="{Math.min(100, (d.session.sets.length / total) * 100)}%"></i></div>

		{#if step && ex}
			<section class="stack">
				<div>
					<p class="dim">Exercise {d.index + 1} of {d.steps.length}</p>
					<h1>{ex.name}</h1>
					<p>{step.test ? range : `${step.sets} sets${ladder ? '' : ` of ${range}`}`}{ex.per_side ? ', each side' : ''}</p>
					{#if ladder && !step.test}<p><strong>{ladder}</strong></p>{/if}
					{#if last && !step.test}<p class="dim">Last time ({niceDate(last.date, store.today).toLowerCase()}): {last.sets.map(show).join(', ')}</p>{/if}
				</div>

				{#if up}
					<div class="card">
						<p>You reached the top of the range two sessions running. Ready to move up{up === 'harder' ? `: ${ex.harder?.toLowerCase()}` : ''}?</p>
						<button class="btn primary small" onclick={() => moveUp(up!)}>Move up</button>
					</div>
				{/if}

				{#if !step.test && (ex.easier || ex.harder || ex.ladder)}
					<Choice label="Version" value={variant} onpick={pickVariant} options={[{ value: 'easier' as Variant, label: ex.ladder ? 'Slow lowers' : 'Easier' }, { value: 'main' as Variant, label: 'Main' }, ...(ex.harder ? [{ value: 'harder' as Variant, label: 'Harder' }] : [])]} />
					{#if how}<p>{how}</p>{/if}
				{/if}

				{#if mine.length}
					<div class="row" aria-label="Sets done">
						{#each mine as s (s.id)}<button class="set num" aria-pressed={editing === s.id} onclick={() => (editing === s.id ? fill() : edit(s))} aria-label="Set {s.set_no}: {show(s)}. Change it">{show(s)}</button>{/each}
					</div>
				{/if}

				{#if d.rest && !editing}
					<div class="rest" role="timer">
						<span class="num">{clock(restLeft)}</span>
						<span>Rest</span>
						<button class="btn small" onclick={() => { d!.rest!.until += 30_000; }}>+30s</button>
						<button class="btn small" onclick={() => { d!.rest = null; keep(); }}>Skip</button>
					</div>
				{/if}

				{#if step.timed && d.stopwatch}
					<p class="big num" role="timer">{clock(Math.floor((now - d.stopwatch) / 1000))}</p>
					<button class="btn primary big" onclick={watch}>Stop</button>
				{:else}
					<Stepper bind:value label={step.timed ? 'Seconds' : 'Reps'} step={step.timed ? 5 : 1} max={step.timed ? 7200 : 1000} />
					{#if step.timed && !editing}<button class="btn" onclick={watch}>Start stopwatch</button>{/if}
					{#if showKg}<label>Added weight (kg)<input type="number" inputmode="decimal" min="0" max="200" step="0.5" bind:value={kg} /></label>{/if}
					<button class={['btn big', { primary: editing || mine.length < step.sets }]} onclick={logSet} data-testid="log-set">
						{editing ? 'Save change' : mine.length < step.sets ? `Done: set ${mine.length + 1} of ${step.sets}` : 'Log an extra set'}
					</button>
					{#if editing}<button class="btn danger" onclick={removeSet}>Remove this set</button>{/if}
				{/if}

				{#if mine.length && !step.test}
					<div class="field">{step.timed ? 'How much was left?' : 'Reps left in the tank'} (aim for {v.plan.target_reps_in_reserve})
						<Choice label="Reps left in the tank" value={mine.at(-1)?.reps_in_reserve ?? null} onpick={setReserve} options={[0, 1, 2, 3, 4].map((n) => ({ value: n, label: n === 4 ? '4+' : `${n}` }))} />
					</div>
				{/if}

				<button class={['btn big', { primary: mine.length >= step.sets }]} onclick={() => go(d!.index + 1)} data-testid="next">
					{d.index + 1 === d.steps.length ? 'Finish up' : `${mine.length ? 'Next' : 'Skip'}: ${mine.length ? d.steps[d.index + 1].exercise.name : 'this one'}`}
				</button>
				<div class="row">
					{#if d.index > 0}<button class="btn small ghost" onclick={() => go(d!.index - 1)}>Back</button>{/if}
					{#if !showKg && !step.test}<button class="btn small ghost" onclick={() => (showKg = true)}>Add weight</button>{/if}
					{#if !mine.length && !step.test}<button class="btn small ghost" onclick={() => (swapping = true)}>Swap exercise</button>{/if}
				</div>
			</section>
		{:else}
			<section class="stack">
				<h1>{complete ? 'All done' : d.session.sets.length ? 'Good work' : 'Nothing logged yet'}</h1>
				{#if d.session.sets.length}
					<p>{d.session.sets.length} sets in {Math.max(1, Math.round((now - d.started) / 60_000))} minutes.</p>
					<div class="field">How hard was it? (1 to 10)
						<Choice label="Effort" bind:value={effort} options={[2, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ value: n, label: `${n}` }))} />
					</div>
					<label>Notes (optional)<textarea bind:value={notes} rows="2" maxlength="2000"></textarea></label>
				{/if}
				<button class="btn primary big" onclick={finish} data-testid="finish">{d.session.sets.length ? 'Save session' : 'Close without saving'}</button>
				<button class="btn ghost" onclick={() => go(Math.max(0, d!.steps.length - 1))}>Back to the exercises</button>
			</section>
		{/if}
	</main>
	{#if swapping}
		<Sheet title="Swap for" onclose={() => (swapping = false)}>
			{#each swapChoices(v.plan).filter((e) => !d!.steps.some((s) => s.exercise.slug === e.slug)) as e (e.slug)}<button class="btn" onclick={() => swap(e.slug)}>{e.name}</button>{/each}
		</Sheet>
	{/if}
{/if}

<style>
	main { padding-bottom: 2rem; }
	.bar { height: 8px; border-radius: 4px; background: var(--soft); overflow: hidden; }
	.bar i { display: block; height: 100%; background: var(--accent); }
	.set { min-width: 56px; min-height: 44px; padding: 0 0.8rem; border: 2px solid transparent; border-radius: 12px; background: var(--soft); font-weight: 700; }
	.set[aria-pressed='true'] { border-color: var(--warm); }
	.rest { display: flex; align-items: center; gap: 0.6rem; padding: 0.6rem 0.6rem 0.6rem 1rem; border-radius: var(--r); background: var(--card); }
	.rest .num { font-size: 1.8rem; font-weight: 700; }
	.rest span:nth-child(2) { flex: 1; color: var(--dim); }
	.big.num { font-size: 4rem; font-weight: 700; text-align: center; line-height: 1.2; }
</style>
