<script lang="ts">
	import { localPhoto } from '#lib/client/sync.ts';
	let { id, large = false }: { id: string; large?: boolean } = $props();
	let src = $state('');
	let failed = $state(false);

	$effect(() => {
		let made = '';
		let gone = false;
		failed = false;
		localPhoto(id).then((data) => {
			if (gone) return;
			if (data) made = URL.createObjectURL(new Blob([data], { type: 'image/jpeg' }));
			src = made || `/api/photos/${id}${large ? '' : '?small'}`;
		});
		return () => {
			gone = true;
			if (made) URL.revokeObjectURL(made);
		};
	});
</script>

{#if failed}
	<div class={['photo gap small dim', { large }]}>Photo needs signal</div>
{:else if src}
	<img class={['photo', { large }]} {src} alt="Meal" loading="lazy" onerror={() => (failed = true)} />
{/if}

<style>
	.photo { width: 72px; height: 72px; object-fit: cover; border-radius: 12px; background: var(--soft); flex: none; }
	.gap { display: grid; place-items: center; text-align: center; font-size: 0.7rem; }
	.large { width: 100%; height: auto; min-height: 120px; }
</style>
