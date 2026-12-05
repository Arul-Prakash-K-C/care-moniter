<script lang="ts">
	type Tab = { key: string; label: string; count?: number };

	let {
		tabs,
		value = $bindable(''),
		ariaLabel = 'Sections',
		class: className = ''
	}: {
		tabs: Tab[];
		value?: string;
		ariaLabel?: string;
		class?: string;
	} = $props();

	function nextIndex(key: string, index: number) {
		if (key === 'ArrowRight') return (index + 1) % tabs.length;
		if (key === 'ArrowLeft') return (index - 1 + tabs.length) % tabs.length;
		if (key === 'Home') return 0;
		if (key === 'End') return tabs.length - 1;
		return -1;
	}

	function onkeydown(event: KeyboardEvent) {
		const next = nextIndex(
			event.key,
			tabs.findIndex((tab) => tab.key === value)
		);
		if (next < 0) return;
		event.preventDefault();
		value = tabs[next].key;
		(event.currentTarget as HTMLElement)
			.querySelectorAll<HTMLElement>('[role="tab"]')
			[next]?.focus();
	}
</script>

<div
	class="inline-flex max-w-full gap-0.5 overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-1 {className}"
	role="tablist"
	aria-label={ariaLabel}
	tabindex="-1"
	{onkeydown}
>
	{#each tabs as tab (tab.key)}
		{@const selected = value === tab.key}
		<button
			type="button"
			role="tab"
			aria-selected={selected}
			tabindex={selected ? 0 : -1}
			class="flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs whitespace-nowrap transition-colors {selected
				? 'bg-white font-semibold text-teal-700 shadow-xs'
				: 'font-medium text-slate-600 hover:text-slate-900'}"
			onclick={() => (value = tab.key)}
		>
			<span>{tab.label}</span>
			{#if tab.count !== undefined}
				<span
					class="inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold {selected
						? 'bg-teal-50 text-teal-700'
						: 'bg-slate-200 text-slate-600'}">{tab.count}</span
				>
			{/if}
		</button>
	{/each}
</div>
