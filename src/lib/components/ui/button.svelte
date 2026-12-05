<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';

	type Props = {
		variant?: 'primary' | 'secondary' | 'subtle' | 'ghost' | 'danger';
		size?: 'sm' | 'md' | 'lg';
		/** Renders an anchor instead of a button. */
		href?: string;
		class?: string;
		children: Snippet;
	};

	let {
		variant = 'primary',
		size = 'md',
		href,
		class: className = '',
		children,
		...rest
	}: Props &
		Omit<HTMLButtonAttributes, keyof Props> &
		Omit<HTMLAnchorAttributes, keyof Props> = $props();

	// The trailing `!` keeps the colour on <a> too: layout.css sets an unlayered `a { color: inherit }`.
	const classes = $derived(
		[
			'inline-flex items-center justify-center gap-1.5 rounded-lg text-sm font-semibold no-underline whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:opacity-50 disabled:pointer-events-none',
			size === 'sm' && 'px-3 py-1.5 min-h-9',
			size === 'md' && 'px-4 py-2 min-h-11',
			size === 'lg' && 'px-5 py-2.5 min-h-11',
			// Non-outlined solid variants reserve the 1px border so they match the height of `secondary` beside them.
			variant === 'primary' &&
				'bg-teal-700 hover:bg-teal-800 text-white! shadow-xs border border-transparent',
			variant === 'secondary' &&
				'bg-white border border-slate-200 hover:bg-slate-50 text-slate-700! shadow-xs',
			variant === 'subtle' && 'bg-slate-100 hover:bg-slate-200 text-slate-600!',
			variant === 'ghost' && 'text-slate-600! hover:bg-slate-100',
			variant === 'danger' &&
				'bg-rose-600 hover:bg-rose-700 text-white! shadow-xs border border-transparent',
			className
		]
			.filter(Boolean)
			.join(' ')
	);
</script>

{#if href}
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
	<a {href} class={classes} {...rest as HTMLAnchorAttributes}>{@render children()}</a>
{:else}
	<button type="button" class={classes} {...rest as HTMLButtonAttributes}
		>{@render children()}</button
	>
{/if}
