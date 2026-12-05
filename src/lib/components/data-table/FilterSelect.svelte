<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLSelectAttributes } from 'svelte/elements';

	interface Option {
		value: string;
		label: string;
	}

	let {
		id = undefined,
		name = 'status',
		value = $bindable(''),
		options = undefined,
		onchange = undefined,
		children,
		class: className = '',
		ariaLabel = undefined,
		widthClass = 'w-full sm:w-40',
		...rest
	}: {
		id?: string;
		name?: string;
		value?: string;
		options?: Option[];
		onchange?: (e: Event) => void;
		children?: Snippet;
		class?: string;
		ariaLabel?: string;
		/** Tailwind width classes; the default suits short option labels. */
		widthClass?: string;
	} & HTMLSelectAttributes = $props();
</script>

<select
	{id}
	{name}
	bind:value
	{onchange}
	aria-label={ariaLabel || name}
	class="{widthClass} cursor-pointer rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2 text-xs text-slate-700 transition focus:border-teal-600 focus:bg-white focus:ring-2 focus:ring-teal-500/20 focus:outline-none {className}"
	{...rest}
>
	{#if options}
		{#each options as opt (opt.value)}
			<option
				value={opt.value}
				selected={opt.value === (value ?? '') || (opt.value === '' && (!value || value === 'all'))}
			>
				{opt.label}
			</option>
		{/each}
	{/if}
	{#if children}
		{@render children()}
	{/if}
</select>
