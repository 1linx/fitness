<script lang="ts">
	let { value = $bindable(), step = 1, min = 0, max = 9999, label }: { value: number; step?: number; min?: number; max?: number; label: string } = $props();
	const add = (n: number) => (value = Math.min(max, Math.max(min, Math.round(((value || 0) + n) * 100) / 100)));
</script>

<div class="stepper" role="group" aria-label={label}>
	<button type="button" onclick={() => add(-step)} aria-label="Less">−</button>
	<input type="number" inputmode="decimal" step="any" {min} {max} bind:value aria-label={label} />
	<button type="button" onclick={() => add(step)} aria-label="More">+</button>
</div>

<style>
	.stepper { display: grid; grid-template-columns: 76px 1fr 76px; gap: 0.5rem; }
	button { height: 76px; border: 0; border-radius: 18px; background: var(--soft); font-size: 2.2rem; line-height: 1; }
	button:active { background: var(--line); }
	.stepper input { text-align: center; font-size: 2.6rem; font-weight: 700; border: 0; background: none; padding: 0; appearance: textfield; -moz-appearance: textfield; }
	input::-webkit-inner-spin-button { appearance: none; }
</style>
