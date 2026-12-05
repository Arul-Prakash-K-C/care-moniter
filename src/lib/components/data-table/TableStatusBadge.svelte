<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		status = '',
		label = '',
		variant = undefined,
		children
	}: {
		status?: string;
		label?: string;
		variant?:
			| 'success'
			| 'warning'
			| 'in_progress'
			| 'neutral'
			| 'error'
			| 'info'
			| 'green'
			| 'blue'
			| 'red'
			| 'amber'
			| 'gray';
		children?: Snippet;
	} = $props();

	const resolvedVariant = $derived.by(() => {
		if (variant === 'green') return 'success';
		if (variant === 'blue') return 'info';
		if (variant === 'red') return 'error';
		if (variant === 'amber') return 'warning';
		if (variant === 'gray') return 'neutral';
		if (variant) return variant;
		const s = (status || '').toLowerCase();
		if (['ready', 'active', 'verified', 'corrected', 'taking', 'done', 'granted'].includes(s))
			return 'success';
		if (['needs_review', 'unconfirmed', 'invited', 'queued', 'uploaded'].includes(s))
			return 'warning';
		if (['processing', 'running'].includes(s)) return 'in_progress';
		if (['failed', 'rejected', 'revoked', 'locked'].includes(s)) return 'error';
		return 'neutral';
	});

	const variantStyles = {
		success: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
		warning: 'bg-amber-50 text-amber-800 border-amber-200',
		in_progress: 'bg-teal-50 text-teal-700 border-teal-200/80',
		neutral: 'bg-slate-100 text-slate-600 border-slate-200',
		error: 'bg-rose-50 text-rose-700 border-rose-200',
		info: 'bg-blue-50 text-blue-700 border-blue-200/80'
	};

	const dotStyles = {
		success: 'bg-emerald-500',
		warning: 'bg-amber-500',
		in_progress: 'bg-teal-600 animate-pulse',
		neutral: 'bg-slate-400',
		error: 'bg-rose-500',
		info: 'bg-blue-500'
	};

	const displayLabel = $derived(label || status.replace(/_/g, ' '));
</script>

<span
	class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-tight whitespace-nowrap capitalize {variantStyles[
		resolvedVariant
	]}"
>
	<span class="h-1.5 w-1.5 rounded-full {dotStyles[resolvedVariant]} shrink-0"></span>
	{#if children}
		{@render children()}
	{:else}
		<span class="whitespace-nowrap">{displayLabel}</span>
	{/if}
</span>
