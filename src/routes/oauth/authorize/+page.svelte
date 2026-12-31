<script lang="ts">
	import '../../../app.css';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<svelte:head><title>Connect an app</title></svelte:head>

<main class="solo">
	<h1>Let {data.name} connect?</h1>
	<p>It will be able to read everything you log, including meal photos. It can add entries, estimates and notes, and suggest plan changes.</p>
	<p>It can't delete anything, or change your plan without you.</p>
	<p>You will be sent back to <strong>{data.host}</strong>. Only allow this if you started it yourself.</p>
	<form method="POST" class="row">
		<button class="btn" name="decision" value="deny">Don't allow</button>
		<button class="btn primary" name="decision" value="allow">Allow</button>
	</form>
	<p class="dim">You can end this at any time in Settings.</p>
</main>
