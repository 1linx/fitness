<script lang="ts">
	import type { Snippet } from 'svelte';
	let { title, onclose, children }: { title: string; onclose: () => void; children: Snippet } = $props();
</script>

<dialog
	{@attach (el: HTMLDialogElement) => el.showModal()}
	{onclose}
	onclick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
	aria-label={title}
>
	<div class="stack inner">
		<div class="between">
			<h2>{title}</h2>
			<form method="dialog"><button class="btn small">Close</button></form>
		</div>
		{@render children()}
	</div>
</dialog>

<style>
	dialog { border: 0; padding: 0; margin: auto auto 0; width: min(100%, 34rem); max-width: none; max-height: 90dvh; border-radius: 24px 24px 0 0; background: var(--card); color: var(--ink); overscroll-behavior: contain; }
	dialog::backdrop { background: rgb(0 0 0 / 0.5); }
	.inner { padding: 1rem 1rem calc(1.25rem + env(safe-area-inset-bottom)); }
</style>
