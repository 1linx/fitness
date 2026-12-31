<script lang="ts">
	import { page } from '$app/state';
	let password = $state('');
	let problem = $state('');
	let busy = $state(false);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		problem = '';
		try {
			const res = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }) });
			if (res.ok) {
				// Only ever go to a page on this site.
				const next = new URL(page.url.searchParams.get('next') ?? '/', location.origin);
				location.href = next.origin === location.origin ? next.pathname + next.search : '/';
				return;
			}
			problem = (await res.json().catch(() => null))?.message ?? 'Signing in failed. Try again.';
		} catch {
			problem = 'No connection. Try again when you have signal.';
		}
		busy = false;
	}
</script>

<svelte:head><title>Sign in</title></svelte:head>
<main class="solo">
	<h1>Sign in</h1>
	<form class="stack" onsubmit={submit}>
		<input type="text" name="username" value="al" autocomplete="username" hidden />
		<label>Password<input type="password" autocomplete="current-password" required bind:value={password} /></label>
		{#if problem}<p class="bad" role="alert">{problem}</p>{/if}
		<button class="btn primary big" disabled={busy}>Sign in</button>
	</form>
</main>
