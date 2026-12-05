<script lang="ts">
	import { ChevronLeft, ChevronRight, ExternalLink, RefreshCw } from '@lucide/svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page as appPage } from '$app/state';
	import Button from '$lib/components/ui/button.svelte';
	import Card from '$lib/components/ui/card.svelte';
	import PageBackLink from '$lib/components/ui/page-back-link.svelte';
	import PageHeader from '$lib/components/ui/page-header.svelte';
	import { t } from '$lib/i18n';
	import {
		documentTypeLabels,
		factKindLabels,
		factText,
		pipeline,
		statusLabels
	} from '$lib/i18n/pipeline';

	let { data, form } = $props();
	const tr = (key: keyof typeof pipeline) => t(pipeline, key, data.lang);

	// Source links (records, brief) open `?page=N`; the arrows and "Show page" override it until
	// the URL changes again.
	const requestedPageNo = $derived(Number(appPage.url.searchParams.get('page')) || 1);
	let pageIndex = $derived(
		Math.max(
			0,
			data.pages.findIndex((candidate) => candidate.pageNo === requestedPageNo)
		)
	);
	let imageFailed = $state(false);
	let retrying = $state(false);
	let refreshing = $state(false);
	const page = $derived(data.pages[pageIndex] ?? null);
	const isPdf = $derived(page?.mimeType === 'application/pdf');

	function show(pageNo: number) {
		const index = data.pages.findIndex((candidate) => candidate.pageNo === pageNo);
		if (index >= 0) {
			pageIndex = index;
			imageFailed = false;
		}
	}

	async function refresh() {
		refreshing = true;
		try {
			await invalidateAll();
		} finally {
			refreshing = false;
		}
	}

	const verificationLabel = (value: string) =>
		value === 'verified'
			? tr('familyVerified')
			: value === 'corrected'
				? tr('corrected')
				: value === 'rejected'
					? tr('rejected')
					: tr('fromRecord');
	const date = (value: string | null) =>
		value
			? new Date(`${value}T00:00:00Z`).toLocaleDateString('en-GB', {
					day: 'numeric',
					month: 'short',
					year: 'numeric',
					timeZone: 'UTC'
				})
			: tr('dateUnknown');
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- every href here is a same-app path built in code. -->

<svelte:head><title>{data.document.title} · CareThread</title></svelte:head>

<PageBackLink href="/app/documents" label={tr('backToRecords')} />
<PageHeader title={data.document.title} />
<p class="mt-1 text-sm text-[var(--sc-muted)]">
	{t(documentTypeLabels, data.document.documentType, data.lang)} ·
	{data.document.providerName ?? tr('providerUnknown')} · {date(data.document.documentDate)} ·
	{t(statusLabels, data.document.status, data.lang)}
	{#if data.document.source === 'simulated_abdm'}
		· <span class="font-bold text-amber-800">{tr('simulated')}</span>
	{/if}
	{#if data.preExtracted}
		· <span class="font-bold text-amber-800">{tr('preExtracted')}</span>
	{/if}
</p>

{#if data.uploaded}
	<p class="mt-3 rounded-lg bg-teal-50 p-3 text-sm text-teal-900" role="status">
		{tr('uploadedBanner')}
	</p>
{/if}
{#if data.duplicate}
	<p class="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
		{tr('duplicateBanner')}
	</p>
{/if}

{#if data.document.status === 'failed'}
	<div
		class="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900"
		role="alert"
	>
		<p>{tr('failedText')}</p>
		{#if data.job?.errorCode === 'provider_unavailable'}<p class="mt-1">
				{tr('failedNoProvider')}
			</p>{/if}
		<form
			method="POST"
			action="?/retry"
			use:enhance={() => {
				retrying = true;
				return async ({ update }) => {
					await update();
					retrying = false;
				};
			}}
		>
			<Button type="submit" variant="secondary" class="mt-2" disabled={retrying}>
				<RefreshCw size={16} aria-hidden="true" />{retrying ? tr('retrying') : tr('retry')}
			</Button>
		</form>
		{#if form?.message}<p class="mt-2">{form.message}</p>{/if}
	</div>
{:else if data.document.status === 'processing' || data.document.status === 'uploaded'}
	<div
		class="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-slate-100 p-3 text-sm"
		role="status"
	>
		<p class="flex-1">{tr('processingText')}</p>
		<Button variant="secondary" onclick={refresh} disabled={refreshing}>{tr('refresh')}</Button>
	</div>
{:else if data.document.status === 'needs_review'}
	<div class="mt-3">
		<Button href="/app/review">{tr('reviewNow')}</Button>
	</div>
{/if}

<div class="mt-4 grid gap-4 lg:grid-cols-2">
	<Card padded={false} class="overflow-hidden">
		{#if page}
			<div class="flex items-center justify-between border-b border-[var(--sc-border)] p-2">
				<button
					type="button"
					class="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg hover:bg-slate-100 disabled:opacity-40"
					aria-label={tr('previousPage')}
					disabled={pageIndex === 0}
					onclick={() => show(data.pages[pageIndex - 1].pageNo)}><ChevronLeft size={20} /></button
				>
				<span class="text-sm font-semibold" aria-live="polite"
					>{tr('page')} {page.pageNo} / {data.pages.length}</span
				>
				<button
					type="button"
					class="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg hover:bg-slate-100 disabled:opacity-40"
					aria-label={tr('nextPage')}
					disabled={pageIndex >= data.pages.length - 1}
					onclick={() => show(data.pages[pageIndex + 1].pageNo)}><ChevronRight size={20} /></button
				>
			</div>
			{#if isPdf}
				<!-- shortcut: PDFs open in the browser's own viewer because x-frame-options DENY blocks
				     embedding; render pages to images if inline PDF viewing is needed. -->
				<div class="p-6 text-center">
					<Button href="/api/files/{page.id}#page={page.pageNo}" target="_blank" rel="noopener">
						<ExternalLink size={16} aria-hidden="true" />{tr('openPdfPage')}
					</Button>
				</div>
			{:else if imageFailed}
				<p class="p-6 text-center text-sm text-rose-700" role="alert">{tr('imageFailed')}</p>
			{:else}
				<img
					src="/api/files/{page.id}"
					alt="{tr('pageImageAlt')} {page.pageNo}"
					class="max-h-[75vh] w-full bg-slate-50 object-contain"
					onerror={() => (imageFailed = true)}
				/>
			{/if}
		{/if}
	</Card>

	<Card>
		<h2 class="text-base font-bold text-[var(--sc-ink)]">{tr('extracted')}</h2>
		{#if data.facts.length === 0}
			<p class="mt-2 text-sm text-[var(--sc-muted)]">{tr('noFacts')}</p>
		{:else}
			<ul class="mt-2 flex flex-col divide-y divide-[var(--sc-border)]">
				{#each data.facts as fact (fact.id)}
					<li class="py-2 {fact.verification === 'rejected' ? 'opacity-50' : ''}">
						<p class="text-xs font-bold text-[var(--sc-muted)] uppercase">
							{t(factKindLabels, fact.kind, data.lang)}
						</p>
						<p
							class="text-sm text-[var(--sc-ink)] {fact.kind === 'unreadable' ||
							fact.kind === 'allergy'
								? 'font-semibold text-[var(--ct-alert)]'
								: ''}"
						>
							{factText(fact.kind, fact.value, data.lang)}
						</p>
						<div class="mt-1 flex flex-wrap items-center gap-2 text-xs">
							<span class="rounded bg-slate-100 px-2 py-0.5 text-slate-700"
								>{verificationLabel(fact.verification)}</span
							>
							<button
								type="button"
								class="min-h-11 cursor-pointer font-semibold text-[var(--sc-primary)] hover:underline"
								onclick={() => show(fact.pageNo)}>{tr('showPage')} {fact.pageNo}</button
							>
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	</Card>
</div>
