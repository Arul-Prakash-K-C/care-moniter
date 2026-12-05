<script lang="ts">
	import { Search, X } from '@lucide/svelte';
	import type { HTMLInputAttributes } from 'svelte/elements';

	let {
		id = undefined,
		name = 'q',
		value = $bindable(''),
		placeholder = 'Search records...',
		class: className = '',
		containerClass = 'flex-1 min-w-[200px]',
		clearable = false,
		...rest
	}: {
		id?: string;
		name?: string;
		value?: string;
		placeholder?: string;
		class?: string;
		containerClass?: string;
		/** Shows a clear (x) button while there is text. */
		clearable?: boolean;
	} & HTMLInputAttributes = $props();
</script>

<div class="relative {containerClass}">
	<Search
		size={15}
		class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
	/>
	<input
		type="text"
		{id}
		{name}
		bind:value
		{placeholder}
		class="w-full pl-9 {clearable
			? 'pr-9'
			: 'pr-4'} rounded-lg border border-slate-200 bg-slate-50/70 py-2 text-xs text-slate-800 placeholder-slate-400 transition focus:border-teal-600 focus:bg-white focus:ring-2 focus:ring-teal-500/20 focus:outline-none {className}"
		{...rest}
	/>
	{#if clearable && value}
		<button
			type="button"
			class="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-1 text-slate-400 hover:text-slate-700"
			aria-label="Clear search"
			onclick={() => (value = '')}
		>
			<X size={14} />
		</button>
	{/if}
</div>
