<script lang="ts">
	import type { Component, Snippet } from 'svelte';

	type IconComponentType = Component<{ size?: number | string }>;

	let {
		title = 'No records found',
		description = 'There are no items matching your criteria.',
		icon = undefined,
		action,
		children,
		colspan = undefined
	}: {
		title?: string;
		description?: string;
		icon?: IconComponentType | Snippet;
		action?: Snippet;
		children?: Snippet;
		colspan?: number;
	} = $props();
</script>

{#snippet emptyContent()}
	<div class="px-6 py-12 text-center">
		{#if icon}
			<div
				class="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400"
			>
				<!-- Components take (anchor, props); an `{#snippet icon()}` takes only the anchor. Function
				     names are not reliable: dev hot-reload wraps components in unnamed functions, and
				     rendering one as a snippet crashed the page (blank Operational reports). -->
				{#if typeof icon === 'function' && icon.length < 2}
					{@render (icon as Snippet)()}
				{:else}
					{@const IconComponent = icon as IconComponentType}
					<IconComponent size={24} />
				{/if}
			</div>
		{/if}
		<h3 class="mb-1 text-sm font-semibold text-slate-800">{title}</h3>
		<p class="mx-auto mb-4 max-w-sm text-xs text-slate-500">{description}</p>
		{#if action}
			<div class="flex items-center justify-center gap-2">
				{@render action()}
			</div>
		{/if}
		{#if children}
			<div class="flex items-center justify-center gap-2">
				{@render children()}
			</div>
		{/if}
	</div>
{/snippet}

{#if colspan}
	<tbody>
		<tr>
			<td {colspan} class="border-none p-0">
				{@render emptyContent()}
			</td>
		</tr>
	</tbody>
{:else}
	{@render emptyContent()}
{/if}
