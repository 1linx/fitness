<script lang="ts">
	import { store } from '#lib/client/store.svelte.ts';
	import { localDate, niceDate } from '#lib/dates.ts';
	import { diffPlan, mergePatch } from '#lib/plan.ts';

	const v = $derived(store.view!);
	const pending = $derived(v.proposals.filter((p) => p.status === 'pending'));
	const decided = $derived(v.proposals.filter((p) => p.status !== 'pending'));
	const kinds = { checkin: 'Check-in', encouragement: 'Encouragement', context: "Claude's memory" };
	const waiting = $derived(v.meals.filter((m) => m.status === 'pending' || m.status === 'auto_estimated').length);
	const decide = (id: string, accept: boolean) => store.save({ kind: 'proposal.decide', data: { id, accept } }, accept ? 'Plan updated' : 'Declined');
	const day = (iso: string) => niceDate(localDate(new Date(iso)), store.today);
</script>

<svelte:head><title>Coach</title></svelte:head>
<main>
	<h1>Coach</h1>
	{#if waiting}<p class="dim">{waiting} {waiting === 1 ? 'meal is' : 'meals are'} waiting for Claude to look at. Open Claude and ask "how was my week?"</p>{/if}

	{#each pending as p (p.id)}
		<section class="card">
			<h2>Suggested plan change</h2>
			<p class="body">{p.reason}</p>
			<ul class="list small">
				{#each diffPlan(v.plan, mergePatch(v.plan, p.change)) as c (c.path)}
					<li><strong>{c.path}</strong><br /><span class="dim">{c.from}</span> → {c.to}</li>
				{:else}<li>Your plan already matches this.</li>{/each}
			</ul>
			<div class="row">
				<button class="btn" onclick={() => decide(p.id, false)}>Decline</button>
				<button class="btn primary" onclick={() => decide(p.id, true)}>Accept</button>
			</div>
		</section>
	{/each}

	{#each v.notes as n (n.id)}
		<article class="card">
			<div class="between"><span class="tag">{kinds[n.kind]}</span><span class="dim small">{day(n.created_at)}</span></div>
			<p class="body">{n.body}</p>
			{#if !n.read_at && n.kind !== 'context'}<button class="btn small" onclick={() => store.save({ kind: 'note.read', data: { id: n.id } }, '')}>Mark as read</button>{/if}
		</article>
	{:else}
		{#if !pending.length}
			<section class="card">
				<h2>No notes yet</h2>
				<p>Connect Claude in <a href="/settings">Settings</a>, then ask it how your week is going. What it writes back appears here.</p>
			</section>
		{/if}
	{/each}

	{#if decided.length}
		<details>
			<summary class="dim">Earlier suggestions</summary>
			<ul class="list small">{#each decided as p (p.id)}<li><span class="tag">{p.status === 'accepted' ? 'Accepted' : 'Declined'}</span> {p.reason}</li>{/each}</ul>
		</details>
	{/if}
</main>

<style>
	.body { white-space: pre-wrap; overflow-wrap: anywhere; }
	li { overflow-wrap: anywhere; }
	summary { padding: 0.5rem 0; cursor: pointer; }
</style>
