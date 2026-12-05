<script lang="ts">
	import { Info } from '@lucide/svelte';
	import type { SubmitFunction } from '@sveltejs/kit';
	import { enhance } from '$app/forms';
	import Button from '$lib/components/ui/button.svelte';
	import Card from '$lib/components/ui/card.svelte';
	import PageHeader from '$lib/components/ui/page-header.svelte';
	import Tabs from '$lib/components/ui/tabs.svelte';
	import { t } from '$lib/i18n';
	import { common } from '$lib/i18n/common';
	import { records } from '$lib/i18n/records';
	import SourceList from './source-list.svelte';

	let { data } = $props();
	const r = (key: keyof typeof records) => t(records, key, data.lang);
	type Medicine = (typeof data.medicines)[number];

	let tab = $state('taking');
	let pending = $state<string | null>(null);
	let errors = $state<Record<string, string>>({});

	const unconfirmed = $derived(data.medicines.filter((med) => med.status === 'unconfirmed'));
	const tabs = $derived([
		{
			key: 'taking',
			label: r('tabTaking'),
			count: data.medicines.filter((med) => med.status === 'taking').length
		},
		{ key: 'unconfirmed', label: r('tabUnconfirmed'), count: unconfirmed.length },
		{
			key: 'stopped',
			label: r('tabStopped'),
			count: data.medicines.filter((med) => med.status === 'stopped').length
		}
	]);
	const listed = $derived(data.medicines.filter((med) => med.status === tab));

	const details = (med: Medicine) =>
		[med.strength, med.form, med.dose, med.frequency, med.route].filter(Boolean).join(' · ');

	const submitStatus =
		(medicationId: string): SubmitFunction =>
		() => {
			pending = medicationId;
			delete errors[medicationId];
			return async ({ result, update }) => {
				pending = null;
				if (result.type === 'failure')
					errors[medicationId] =
						typeof result.data?.message === 'string' ? result.data.message : r('actionFailed');
				// An error (e.g. a lost session) stays on the page instead of replacing it.
				if (result.type === 'error') errors[medicationId] = r('actionFailed');
				else await update();
			};
		};
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- every href here is a same-app path built on the server. -->

<svelte:head><title>{r('medicinesTitle')} · CareThread</title></svelte:head>

<PageHeader title={r('medicinesTitle')} />

{#snippet statusForm(med: Medicine, status: 'taking' | 'stopped', label: string)}
	<form method="POST" action="?/setStatus" use:enhance={submitStatus(med.id)}>
		<input type="hidden" name="medicationId" value={med.id} />
		<input type="hidden" name="status" value={status} />
		<Button
			type="submit"
			variant={status === 'taking' ? 'primary' : 'secondary'}
			disabled={pending !== null}
			class="w-full"
		>
			{pending === med.id ? r('saving') : label}
		</Button>
	</form>
{/snippet}

{#snippet notes(med: Medicine)}
	{#if med.notes.length}
		<ul class="mt-2 flex flex-col gap-1 text-sm text-slate-700">
			{#each med.notes as note, index (index)}
				<li class="flex items-start gap-1.5">
					<Info size={16} class="mt-0.5 shrink-0 text-slate-500" aria-hidden="true" />
					{#if note.kind === 'listed_by_providers'}
						<span class="font-semibold">{r('listedBy').replace('{n}', String(note.count))}</span>
					{:else}
						<a href={note.href} class="hover:underline">
							{note.kind === 'on_latest' ? r('onLatest') : r('notOnNewer')}
							{note.providerName}{#if note.date}, {note.date}{/if}
						</a>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
{/snippet}

{#snippet heading(med: Medicine)}
	<div class="flex flex-wrap items-center gap-2">
		<h3 class="text-base font-bold text-[var(--sc-ink)]">{med.displayName}</h3>
		{#if med.isBloodThinning}
			<span class="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700"
				>{r('bloodThinning')}</span
			>
		{/if}
	</div>
	{#if med.genericName.toLowerCase() !== med.displayName.toLowerCase()}
		<p class="text-xs text-[var(--sc-muted)]">{med.genericName}</p>
	{/if}
	{#if details(med)}<p class="text-sm text-slate-700">{details(med)}</p>{/if}
{/snippet}

{#if !data.medicines.length}
	<Card class="mt-4 text-center">
		<p class="text-sm text-[var(--sc-muted)]">{r('emptyRecords')}</p>
		<Button href="/app/upload" class="mt-3">{r('uploadRecords')}</Button>
	</Card>
{:else}
	<div class="mt-4 grid gap-4 lg:grid-cols-2 lg:items-start">
		<Card>
			<h2 class="text-lg font-bold text-[var(--sc-ink)]">{r('takingToday')}</h2>
			<p class="mt-1 text-sm text-[var(--sc-muted)]">{r('takingTodayHelp')}</p>
			{#if !data.canEdit}
				<p class="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{r('ownerOnly')}</p>
			{/if}
			{#if unconfirmed.length}
				<ul class="mt-3 divide-y divide-slate-100">
					{#each unconfirmed as med (med.id)}
						<li class="py-3">
							{@render heading(med)}
							{@render notes(med)}
							{#if data.canEdit}
								<div class="mt-3 grid grid-cols-2 gap-2">
									{@render statusForm(med, 'taking', r('yesTaking'))}
									{@render statusForm(med, 'stopped', r('noStopped'))}
								</div>
							{/if}
							{#if errors[med.id]}
								<p class="mt-2 text-sm text-rose-700" role="alert">{errors[med.id]}</p>
							{/if}
						</li>
					{/each}
				</ul>
			{:else}
				<p class="mt-3 text-sm font-semibold text-teal-800">{r('checklistDone')}</p>
			{/if}
		</Card>

		<section>
			<Tabs {tabs} bind:value={tab} ariaLabel={r('medicinesTitle')} />
			{#if !listed.length}
				<p class="mt-3 text-sm text-[var(--sc-muted)]">{r('noMedicines')}</p>
			{/if}
			<ul class="mt-3 flex flex-col gap-3">
				{#each listed as med (med.id)}
					<li>
						<Card padded={false} class="p-4">
							{@render heading(med)}
							<p class="mt-1 text-xs text-[var(--sc-muted)]">
								{#if med.firstSeenDate}{r('firstSeen')}: {med.firstSeenDate}{/if}
								{#if med.lastSeenDate}· {r('lastSeen')}: {med.lastSeenDate}{/if}
							</p>
							{@render notes(med)}
							<details class="mt-2">
								<summary class="min-h-11 cursor-pointer py-2 text-sm font-semibold text-slate-700"
									>{r('history')}</summary
								>
								<SourceList sources={med.sources} lang={data.lang} />
							</details>
							{#if data.canEdit && med.status !== 'unconfirmed'}
								<div class="mt-2 max-w-48">
									{#if med.status === 'taking'}
										{@render statusForm(med, 'stopped', r('markStopped'))}
									{:else}
										{@render statusForm(med, 'taking', r('markTaking'))}
									{/if}
								</div>
							{/if}
							{#if errors[med.id]}
								<p class="mt-2 text-sm text-rose-700" role="alert">{errors[med.id]}</p>
							{/if}
						</Card>
					</li>
				{/each}
			</ul>
		</section>
	</div>
{/if}

<p class="mt-4 text-xs text-[var(--sc-muted)]">{t(common, 'noAdvice', data.lang)}</p>
