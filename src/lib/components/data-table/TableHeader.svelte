<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Column {
		label: string;
		align?: 'left' | 'center' | 'right';
		class?: string;
	}

	let {
		columns,
		children,
		class: className = ''
	}: {
		columns?: Column[];
		children?: Snippet;
		class?: string;
	} = $props();
</script>

<thead
	class="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold tracking-wider text-slate-500 uppercase {className}"
>
	{#if columns}
		<tr>
			{#each columns as col, __i (__i)}
				<th
					class="px-6 py-3.5 font-semibold {col.align === 'right'
						? 'text-right'
						: col.align === 'center'
							? 'text-center'
							: 'text-left'} {col.class ?? ''}"
					scope="col"
				>
					{col.label}
				</th>
			{/each}
		</tr>
	{:else if children}
		{@render children()}
	{/if}
</thead>
