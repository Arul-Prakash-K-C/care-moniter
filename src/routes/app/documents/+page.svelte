<script lang="ts">
	import { ChevronRight, Upload } from '@lucide/svelte';
	import { navigating } from '$app/state';
	import Button from '$lib/components/ui/button.svelte';
	import Card from '$lib/components/ui/card.svelte';
	import LoadingState from '$lib/components/ui/loading-state.svelte';
	import PageHeader from '$lib/components/ui/page-header.svelte';
	import { t } from '$lib/i18n';
	import { documentTypeLabels, pipeline, statusLabels } from '$lib/i18n/pipeline';
	import { careDocumentTypes } from '$lib/types/care';

	let { data } = $props();
	const tr = (key: keyof typeof pipeline) => t(pipeline, key, data.lang);
	const filtered = $derived(Object.values(data.filters).some(Boolean));
	const date = (value: string | null) =>
		value
			? new Date(`${value}T00:00:00Z`).toLocaleDateString('en-GB', {
					day: 'numeric',
					month: 'short',
					year: 'numeric',
					timeZone: 'UTC'
				})
			: tr('dateUnknown');
	const statusClass: Record<string, string> = {
		needs_review: 'bg-amber-100 text-amber-900',
		failed: 'bg-rose-100 text-rose-800',
		ready: 'bg-teal-50 text-teal-800',
		processing: 'bg-slate-100 text-slate-700',
		uploaded: 'bg-slate-100 text-slate-700'
	};
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- every href here is a same-app path built in code. -->

<svelte:head><title>{tr('documentsTitle')} · CareThread</title></svelte:head>

<PageHeader title={tr('documentsTitle')}>
	{#snippet actions()}
		<Button href="/app/upload"><Upload size={16} aria-hidden="true" />{tr('uploadNew')}</Button>
	{/snippet}
</PageHeader>

<form method="GET" class="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-[1fr_1fr_auto_auto_auto]">
	<label class="text-xs font-semibold text-slate-600">
		{tr('filterProvider')}
		<select
			name="provider"
			class="mt-1 block min-h-11 w-full rounded-lg border-slate-300 text-base"
		>
			<option value="">{tr('allProviders')}</option>
			{#each data.providers as provider (provider.id)}
				<option value={provider.id} selected={data.filters.provider === provider.id}
					>{provider.name}</option
				>
			{/each}
		</select>
	</label>
	<label class="text-xs font-semibold text-slate-600">
		{tr('filterType')}
		<select name="type" class="mt-1 block min-h-11 w-full rounded-lg border-slate-300 text-base">
			<option value="">{tr('allTypes')}</option>
			{#each careDocumentTypes as type (type)}
				<option value={type} selected={data.filters.type === type}
					>{t(documentTypeLabels, type, data.lang)}</option
				>
			{/each}
		</select>
	</label>
	<label class="text-xs font-semibold text-slate-600">
		{tr('filterFrom')}
		<input
			type="date"
			name="from"
			value={data.filters.from ?? ''}
			class="mt-1 block min-h-11 w-full rounded-lg border-slate-300 text-base"
		/>
	</label>
	<label class="text-xs font-semibold text-slate-600">
		{tr('filterTo')}
		<input
			type="date"
			name="to"
			value={data.filters.to ?? ''}
			class="mt-1 block min-h-11 w-full rounded-lg border-slate-300 text-base"
		/>
	</label>
	<div class="col-span-2 flex items-end gap-2 lg:col-span-1">
		<Button type="submit" variant="secondary" class="flex-1">{tr('applyFilters')}</Button>
		{#if filtered}
			<Button href="/app/documents" variant="ghost">{tr('clearFilters')}</Button>
		{/if}
	</div>
</form>

{#if navigating.to?.url.pathname === '/app/documents'}
	<LoadingState />
{:else if data.documents.length === 0}
	<Card class="mt-4">
		<p class="text-sm text-[var(--sc-muted)]">
			{filtered ? tr('noMatches') : tr('noDocuments')}
		</p>
	</Card>
{:else}
	<ul class="mt-4 flex flex-col gap-2">
		{#each data.documents as document (document.id)}
			<li>
				<a
					href="/app/documents/{document.id}"
					class="flex min-h-16 items-center gap-3 rounded-xl border border-[#d3dcde] bg-white p-3 no-underline shadow-xs hover:bg-slate-50"
				>
					<div class="min-w-0 flex-1">
						<p class="truncate font-semibold text-[var(--sc-ink)]">{document.title}</p>
						<p class="truncate text-xs text-[var(--sc-muted)]">
							{t(documentTypeLabels, document.documentType, data.lang)} ·
							{document.providerName ?? tr('providerUnknown')} · {date(document.documentDate)}
							{#if document.source === 'simulated_abdm'}
								· <span class="font-bold text-amber-800">{tr('simulated')}</span>
							{/if}
						</p>
					</div>
					<div class="flex shrink-0 flex-col items-end gap-1">
						<span class="rounded px-2 py-0.5 text-xs font-semibold {statusClass[document.status]}"
							>{t(statusLabels, document.status, data.lang)}</span
						>
						{#if document.toReview > 0}
							<span class="text-xs font-semibold text-amber-800"
								>{document.toReview} {tr('toReview')}</span
							>
						{/if}
					</div>
					<ChevronRight size={18} class="shrink-0 text-slate-400" aria-hidden="true" />
				</a>
			</li>
		{/each}
	</ul>
{/if}
