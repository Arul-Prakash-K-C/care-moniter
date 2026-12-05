<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		kicker,
		title,
		actions
	}: {
		/** Small uppercase label above the title. */
		kicker?: string;
		title: string;
		/** Page-level buttons/links shown beside the title (below it on phones). */
		actions?: Snippet;
	} = $props();
</script>

<header class="flex flex-wrap items-end justify-between gap-3">
	<div class="min-w-0">
		{#if kicker}
			<span class="text-[11px] font-bold tracking-wider text-[var(--sc-primary)] uppercase"
				>{kicker}</span
			>
		{/if}
		<h1 class="text-xl font-bold break-words text-[var(--sc-ink)] sm:text-2xl">{title}</h1>
	</div>
	{#if actions}
		<div class="flex flex-wrap items-center gap-2">{@render actions()}</div>
	{/if}
</header>
