<script lang="ts">
	import { niceDate } from '#lib/dates.ts';

	type Point = { date: string; value: number | null; faint?: number | null; target?: number | null };
	let {
		title, points, kind = 'line', unit = '', digits = 0, zero = kind === 'bar', refs = [], valueName = title, faintName = 'Reading', targetName = 'Planned', note = ''
	}: {
		title: string; points: Point[]; kind?: 'line' | 'bar'; unit?: string; digits?: number; zero?: boolean;
		refs?: { value: number; label: string }[]; valueName?: string; faintName?: string; targetName?: string; note?: string;
	} = $props();

	const H = 170, L = 40, R = 14, T = 16, B = 24;
	let W = $state(320);
	let active = $state<number | null>(null);

	const all = $derived([...points.flatMap((p) => [p.value, p.faint, p.target]).filter((v): v is number => v != null), ...refs.map((r) => r.value)]);
	const scale = $derived.by(() => {
		let lo = zero ? 0 : Math.min(...all), hi = Math.max(...all, zero ? 1 : -Infinity);
		if (lo === hi) { lo -= 1; hi += 1; }
		const raw = (hi - lo) / 3, mag = 10 ** Math.floor(Math.log10(raw));
		let step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
		if (digits === 0) step = Math.max(1, step);
		lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
		const ticks: number[] = [];
		for (let t = lo; t <= hi + step / 1e6; t += step) ticks.push(Math.round(t * 1000) / 1000);
		return { lo, hi, ticks };
	});
	const first = $derived(Date.parse(points[0]?.date ?? '')), span = $derived(Math.max(1, Date.parse(points.at(-1)?.date ?? '') - first));
	const x = (i: number) =>
		kind === 'bar' ? L + ((i + 0.5) * (W - L - R)) / points.length
		: points.length === 1 ? (L + W - R) / 2 : L + 6 + ((Date.parse(points[i].date) - first) / span) * (W - L - R - 6);
	const y = (v: number) => T + (1 - (v - scale.lo) / (scale.hi - scale.lo)) * (H - T - B);
	const bw = $derived(Math.min(24, ((W - L - R) / points.length) * 0.62));
	const fmt = (v: number) => v.toLocaleString('en-GB', { maximumFractionDigits: digits }) + unit;
	const tick = (v: number) => (v >= 10000 ? `${v / 1000}K` : v.toLocaleString('en-GB'));
	const bar = (i: number, v: number) => {
		const h = y(scale.lo) - y(v), r = Math.min(4, h, bw / 2), l = x(i) - bw / 2;
		return `M${l} ${y(scale.lo)}V${y(v) + r}Q${l} ${y(v)} ${l + r} ${y(v)}H${l + bw - r}Q${l + bw} ${y(v)} ${l + bw} ${y(v) + r}V${y(scale.lo)}Z`;
	};
	const path = $derived(points.map((p, i) => (p.value == null ? '' : `${x(i)} ${y(p.value)}`)).filter(Boolean).join('L'));
	const p = $derived(active === null ? null : points[active]);
	const last = $derived(points.findLastIndex((p) => p.value != null));
	const hasFaint = $derived(points.some((p) => p.faint != null)), hasTarget = $derived(points.some((p) => p.target != null));

	function move(e: PointerEvent & { currentTarget: SVGElement }) {
		const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
		active = points.reduce((best, _, i) => (Math.abs(x(i) - px) < Math.abs(x(best) - px) ? i : best), 0);
	}
	function key(e: KeyboardEvent) {
		if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
		e.preventDefault();
		active = Math.min(points.length - 1, Math.max(0, (active ?? points.length) + (e.key === 'ArrowLeft' ? -1 : 1)));
	}
</script>

<section class="card">
	<div>
		<h2>{title}</h2>
		{#if note}<p class="small dim">{note}</p>{/if}
	</div>
	{#if !points.some((p) => p.value != null)}
		<p class="dim">Nothing logged yet.</p>
	{:else}
		{#if hasFaint || hasTarget}
			<p class="legend small dim"><span class="key {kind}"></span>{valueName}<span class="key {hasFaint ? 'dot' : 'track'}"></span>{hasFaint ? faintName : targetName}</p>
		{/if}
		<div class="plot" bind:clientWidth={W}>
			<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
			<svg width={W} height={H} role="img" tabindex="0" aria-label="{title}. Latest: {fmt(points[last].value!)}. Full figures are in the table below."
				onpointermove={move} onpointerdown={move} onpointerleave={() => (active = null)} onkeydown={key} onblur={() => (active = null)}>
				{#each scale.ticks as t (t)}
					<line x1={L} x2={W - R} y1={y(t)} y2={y(t)} class="grid" /><text x={L - 6} y={y(t) + 4} text-anchor="end">{tick(t)}</text>
				{/each}
				{#if kind === 'bar'}
					{#each points as p, i (p.date)}
						{#if p.target}<path d={bar(i, p.target)} class="track" />{/if}
						{#if p.value}<path d={bar(i, p.value)} class={['fill', { lift: active === i }]} />{/if}
					{/each}
				{/if}
				{#each refs as r (r.label)}
					<line x1={L} x2={W - R} y1={y(r.value)} y2={y(r.value)} class="ref" /><text x={W - R} y={y(r.value) - 5} text-anchor="end">{r.label} {fmt(r.value)}</text>
				{/each}
				{#if kind === 'line'}
					{#if active !== null}<line x1={x(active)} x2={x(active)} y1={T} y2={H - B} class="cross" />{/if}
					{#each points as p, i (i)}{#if p.faint != null}<circle cx={x(i)} cy={y(p.faint)} r="3" class="faint" />{/if}{/each}
					<path d="M{path}" class="line" />
					{#each [last, active] as i, n (n)}{#if i !== null && points[i]?.value != null}<circle cx={x(i)} cy={y(points[i].value!)} r="5" class="end" />{/if}{/each}
				{/if}
				<text x={L} y={H - 6}>{niceDate(points[0].date)}</text>
				{#if points.length > 1}<text x={W - R} y={H - 6} text-anchor="end">{niceDate(points.at(-1)!.date)}</text>{/if}
			</svg>
			{#if active !== null && p}
				<div class="tip small" style:left="{Math.min(W - 150, Math.max(0, x(active) - 70))}px" role="status">
					<strong>{p.value == null ? 'No figure' : fmt(p.value)}</strong> <span class="dim">{valueName}</span>
					{#if p.faint != null}<br /><strong>{fmt(p.faint)}</strong> <span class="dim">{faintName}</span>{/if}
					{#if p.target != null}<br /><strong>{fmt(p.target)}</strong> <span class="dim">{targetName}</span>{/if}
					<br /><span class="dim">{kind === 'bar' ? 'Week of ' : ''}{niceDate(p.date)}</span>
				</div>
			{/if}
		</div>
		<details class="small">
			<summary>Show as a table</summary>
			<table class="num">
				<thead><tr><th>Date</th><th>{valueName}</th>{#if hasFaint}<th>{faintName}</th>{/if}{#if hasTarget}<th>{targetName}</th>{/if}</tr></thead>
				<tbody>
					{#each [...points].reverse() as p, i (i)}
						<tr><td>{niceDate(p.date)}</td><td>{p.value == null ? '–' : fmt(p.value)}</td>{#if hasFaint}<td>{p.faint == null ? '–' : fmt(p.faint)}</td>{/if}{#if hasTarget}<td>{p.target ?? '–'}</td>{/if}</tr>
					{/each}
				</tbody>
			</table>
			{#each refs as r (r.label)}<p class="dim">{r.label}: {fmt(r.value)}</p>{/each}
		</details>
	{/if}
</section>

<style>
	.plot { position: relative; min-width: 0; }
	svg { display: block; touch-action: pan-y; }
	text { font-size: 11px; fill: var(--dim); font-variant-numeric: tabular-nums; paint-order: stroke; stroke: var(--card); stroke-width: 4px; stroke-linejoin: round; }
	.grid { stroke: var(--line); }
	.ref { stroke: var(--dim); stroke-width: 1.5; stroke-dasharray: 6 4; }
	.cross { stroke: var(--dim); }
	.line { fill: none; stroke: var(--series); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
	.end { fill: var(--series); stroke: var(--card); stroke-width: 2; }
	.faint { fill: var(--series); opacity: 0.35; }
	.fill { fill: var(--series); }
	.fill.lift { opacity: 0.8; }
	path.track { fill: var(--track); }
	.tip { position: absolute; top: 0; width: 150px; padding: 0.4rem 0.6rem; border-radius: 10px; background: var(--card); border: 1px solid var(--line); box-shadow: 0 4px 14px rgb(0 0 0 / 0.15); pointer-events: none; }
	.legend { display: flex; align-items: center; gap: 0.4rem; }
	.key { width: 14px; height: 3px; border-radius: 2px; background: var(--series); }
	.key.bar, .key.track { height: 12px; }
	.key.track { background: var(--track); }
	.key.dot { width: 7px; height: 7px; border-radius: 50%; opacity: 0.35; }
	.key + .key, .key.dot, .key.track { margin-left: 0.7rem; }
	summary { cursor: pointer; padding: 0.4rem 0; color: var(--dim); }
	table { width: 100%; border-collapse: collapse; }
	th, td { text-align: left; padding: 0.3rem 0.4rem 0.3rem 0; border-top: 1px solid var(--line); }
</style>
