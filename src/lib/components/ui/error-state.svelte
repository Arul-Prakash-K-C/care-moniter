<script lang="ts">
	import { CircleAlert } from '@lucide/svelte';
	import type { Snippet } from 'svelte';

	let {
		title = 'Something went wrong',
		message = 'Please try again in a moment.',
		action,
		class: className = ''
	}: { title?: string; message?: string; action?: Snippet; class?: string } = $props();
</script>

<div class="px-6 py-12 text-center {className}" role="alert">
	<div
		class="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600"
	>
		<CircleAlert size={24} />
	</div>
	<h3 class="mb-1 text-sm font-semibold text-slate-800">{title}</h3>
	<p class="mx-auto mb-4 max-w-sm text-xs text-slate-500">{message}</p>
	{#if action}
		<div class="flex items-center justify-center gap-2">{@render action()}</div>
	{/if}
</div>
