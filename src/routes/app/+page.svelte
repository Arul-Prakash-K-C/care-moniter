<script lang="ts">
	import {
		ChevronRight,
		CircleAlert,
		CreditCard,
		FileText,
		ScanLine,
		Share2,
		Siren
	} from '@lucide/svelte';
	import Button from '$lib/components/ui/button.svelte';
	import Card from '$lib/components/ui/card.svelte';
	import PageHeader from '$lib/components/ui/page-header.svelte';
	import { t } from '$lib/i18n';
	import { common } from '$lib/i18n/common';
	import { records } from '$lib/i18n/records';

	let { data } = $props();
	const r = (key: keyof typeof records) => t(records, key, data.lang);

	const attention = $derived.by(() => {
		const home = data.home;
		if (!home) return [];
		const items: Array<{ href: string; text: string; alert?: boolean }> = [];
		if (home.counts.toReview)
			items.push({ href: '/app/review', text: `${home.counts.toReview} ${r('attentionReview')}` });
		if (home.counts.unconfirmedMedicines)
			items.push({
				href: '/app/medicines',
				text: `${home.counts.unconfirmedMedicines} ${r('attentionMedicines')}`
			});
		if (!home.allergiesRecorded)
			items.push({ href: '/app/conditions', text: r('attentionAllergies'), alert: true });
		if (home.counts.gaps)
			items.push({
				href: '/app/timeline',
				text: `${home.counts.gaps} ${r('attentionGaps')}`,
				alert: true
			});
		if (home.counts.failed)
			items.push({ href: '/app/documents', text: `${home.counts.failed} ${r('attentionFailed')}` });
		if (home.counts.processing)
			items.push({
				href: '/app/documents',
				text: `${home.counts.processing} ${r('attentionProcessing')}`
			});
		return items;
	});
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- every href here is a same-app path. -->

<svelte:head><title>{r('homeTitle')} · CareThread</title></svelte:head>

{#if !data.home}
	<Card class="mx-auto mt-8 max-w-md text-center">
		<h1 class="text-xl font-bold text-[var(--sc-ink)]">{r('noCircleTitle')}</h1>
		<p class="mt-2 text-sm text-[var(--sc-muted)]">{r('noCircleBody')}</p>
		<Button href="/app/onboarding" class="mt-4 w-full">{r('startSetup')}</Button>
	</Card>
{:else}
	{@const home = data.home}
	<PageHeader title={r('homeTitle')} />

	<div class="mt-4 grid gap-4 lg:grid-cols-2">
		<Card>
			{#if home.patient}
				<h2 class="text-lg font-bold text-[var(--sc-ink)]">{home.patient.name}</h2>
				<p class="text-sm text-[var(--sc-muted)]">
					{[
						home.patient.age !== null ? `${home.patient.age} ${r('years')}` : null,
						home.patient.sex,
						home.patient.bloodGroup
					]
						.filter(Boolean)
						.join(' · ')}
				</p>
			{/if}
			<dl class="mt-4 grid grid-cols-3 gap-2 text-center">
				<a href="/app/documents" class="rounded-lg bg-slate-50 p-3 no-underline hover:bg-slate-100">
					<dt class="text-xs text-[var(--sc-muted)]">{r('documents')}</dt>
					<dd class="text-2xl font-bold text-[var(--sc-ink)]">{home.counts.documents}</dd>
				</a>
				<a href="/app/review" class="rounded-lg bg-slate-50 p-3 no-underline hover:bg-slate-100">
					<dt class="text-xs text-[var(--sc-muted)]">{r('toReview')}</dt>
					<dd class="text-2xl font-bold text-[var(--sc-ink)]">{home.counts.toReview}</dd>
				</a>
				<a href="/app/timeline" class="rounded-lg bg-slate-50 p-3 no-underline hover:bg-slate-100">
					<dt class="text-xs text-[var(--sc-muted)]">{r('gaps')}</dt>
					<dd class="text-2xl font-bold text-[var(--sc-ink)]">{home.counts.gaps}</dd>
				</a>
			</dl>
		</Card>

		<div class="grid grid-cols-2 gap-3">
			<Button href="/app/upload" size="lg" class="min-h-20 flex-col">
				<ScanLine size={24} aria-hidden="true" />{r('scanRecords')}
			</Button>
			<Button href="/app/brief" size="lg" variant="secondary" class="min-h-20 flex-col">
				<Siren size={24} aria-hidden="true" />{r('emergencyBrief')}
			</Button>
			<Button href="/app/share" size="lg" variant="secondary" class="min-h-20 flex-col">
				<Share2 size={24} aria-hidden="true" />{r('share')}
			</Button>
			<Button href="/app/emergency-card" size="lg" variant="secondary" class="min-h-20 flex-col">
				<CreditCard size={24} aria-hidden="true" />{r('emergencyCard')}
			</Button>
		</div>
	</div>

	<Card class="mt-4">
		<h2 class="text-base font-bold text-[var(--sc-ink)]">{r('needsAttention')}</h2>
		{#if attention.length}
			<ul class="mt-2 divide-y divide-slate-100">
				{#each attention as item (item.text)}
					<li>
						<a
							href={item.href}
							class="flex min-h-11 items-center gap-3 py-2 text-sm text-[var(--sc-ink)] no-underline hover:text-[var(--sc-primary)]"
						>
							{#if item.alert}
								<CircleAlert size={18} class="shrink-0 text-[var(--ct-alert)]" aria-hidden="true" />
							{:else}
								<FileText size={18} class="shrink-0 text-slate-500" aria-hidden="true" />
							{/if}
							<span class="flex-1">{item.text}</span>
							<ChevronRight size={16} aria-hidden="true" />
						</a>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="mt-2 text-sm text-[var(--sc-muted)]">{r('allClear')}</p>
		{/if}
	</Card>

	<p class="mt-4 text-xs text-[var(--sc-muted)]">{t(common, 'noAdvice', data.lang)}</p>
{/if}
