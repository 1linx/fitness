<script lang="ts" generics="T extends string | number">
	let { value = $bindable(), options, label, onpick }: { value: T | null; options: { value: T; label: string }[]; label: string; onpick?: (v: T) => void } = $props();
</script>

<div class="choice" role="group" aria-label={label}>
	{#each options as o (o.value)}
		<button type="button" aria-pressed={value === o.value} onclick={() => { value = o.value; onpick?.(o.value); }}>{o.label}</button>
	{/each}
</div>

<style>
	.choice { display: flex; gap: 0.35rem; }
	button { flex: 1; min-width: 0; min-height: 46px; padding: 0 0.3rem; border: 0; border-radius: 12px; background: var(--soft); font-weight: 600; }
	button[aria-pressed='true'] { background: var(--accent); color: var(--on-accent); }
</style>
