<script lang="ts">
	import { CircleAlert } from '@lucide/svelte';
	import type { SubmitFunction } from '@sveltejs/kit';
	import { enhance } from '$app/forms';
	import Button from '$lib/components/ui/button.svelte';
	import Card from '$lib/components/ui/card.svelte';
	import PageHeader from '$lib/components/ui/page-header.svelte';
	import { t } from '$lib/i18n';
	import { common } from '$lib/i18n/common';
	import { records } from '$lib/i18n/records';
	import SourceList from '../medicines/source-list.svelte';

	let { data } = $props();
	const r = (key: keyof typeof records) => t(records, key, data.lang);

	let pending = $state<'add' | 'nka' | null>(null);
	let error = $state<{ form: 'add' | 'nka'; message: string } | null>(null);

	const submit =
		(form: 'add' | 'nka'): SubmitFunction =>
		() => {
			pending = form;
			error = null;
			return async ({ result, update }) => {
				pending = null;
				if (result.type === 'failure')
					error = {
						form,
						message:
							typeof result.data?.message === 'string' ? result.data.message : r('actionFailed')
					};
				if (result.type === 'error') error = { form, message: r('actionFailed') };
				else await update();
			};
		};
</script>

<svelte:head><title>{r('conditionsTitle')} · CareThread</title></svelte:head>

<PageHeader title={r('conditionsTitle')} />

<div class="mt-4 grid gap-4 lg:grid-cols-2 lg:items-start">
	<Card>
		<h2 class="flex items-center gap-2 text-lg font-bold text-[var(--sc-ink)]">
			<CircleAlert size={20} class="text-[var(--ct-alert)]" aria-hidden="true" />{r('allergies')}
		</h2>

		{#if data.allergyStatus === 'listed'}
			<ul class="mt-3 divide-y divide-slate-100">
				{#each data.allergies as allergy (allergy.id)}
					<li class="py-3">
						<p class="text-base font-bold text-[var(--ct-alert)]">{allergy.substance}</p>
						{#if allergy.reaction}
							<p class="text-sm text-slate-700">{r('reaction')}: {allergy.reaction}</p>
						{/if}
						{#if allergy.recordedBy === 'caregiver'}
							<p class="text-xs font-semibold text-teal-800">{r('recordedByCaregiver')}</p>
						{:else}
							<SourceList sources={allergy.sources} lang={data.lang} />
						{/if}
					</li>
				{/each}
			</ul>
		{:else if data.allergyStatus === 'none_confirmed'}
			<p class="mt-3 text-sm font-semibold text-slate-800">
				{r('allergyNoneConfirmed')}
				{data.noKnownAllergiesConfirmedAt?.slice(0, 10)}
			</p>
		{:else}
			<p class="mt-3 text-sm text-[var(--ct-alert)]">{r('allergyNoneRecorded')}</p>
		{/if}

		{#if data.canEdit}
			<form
				method="POST"
				action="?/addAllergy"
				use:enhance={submit('add')}
				class="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4"
			>
				<h3 class="text-base font-bold text-[var(--sc-ink)]">{r('addAllergy')}</h3>
				<label class="flex flex-col gap-1 text-sm font-semibold text-slate-700">
					{r('substance')}
					<input
						name="substance"
						required
						maxlength="200"
						placeholder={r('substanceHint')}
						class="min-h-11 rounded-lg border-slate-300"
					/>
				</label>
				<label class="flex flex-col gap-1 text-sm font-semibold text-slate-700">
					{r('reactionOptional')}
					<input name="reaction" maxlength="200" class="min-h-11 rounded-lg border-slate-300" />
				</label>
				{#if error?.form === 'add'}
					<p class="text-sm text-rose-700" role="alert">{error.message}</p>
				{/if}
				<Button type="submit" disabled={pending !== null}>
					{pending === 'add' ? r('saving') : r('addAllergy')}
				</Button>
			</form>

			{#if data.allergyStatus === 'none_recorded'}
				<form
					method="POST"
					action="?/confirmNoKnownAllergies"
					use:enhance={submit('nka')}
					class="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-4"
				>
					<p class="text-sm text-slate-700">{r('confirmNkaHelp')}</p>
					{#if error?.form === 'nka'}
						<p class="text-sm text-rose-700" role="alert">{error.message}</p>
					{/if}
					<Button type="submit" variant="secondary" disabled={pending !== null}>
						{pending === 'nka' ? r('saving') : r('confirmNka')}
					</Button>
				</form>
			{/if}
		{:else}
			<p class="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{r('ownerOnly')}</p>
		{/if}
	</Card>

	<Card>
		<h2 class="text-lg font-bold text-[var(--sc-ink)]">{r('conditions')}</h2>
		{#if data.conditions.length}
			<ul class="mt-3 divide-y divide-slate-100">
				{#each data.conditions as condition (condition.id)}
					<li class="py-3">
						<p class="text-base font-bold text-[var(--sc-ink)]">{condition.text}</p>
						<p class="text-xs text-[var(--sc-muted)]">
							{#if condition.firstDocumentedDate}{r('firstDocumented')}: {condition.firstDocumentedDate}{/if}
							{#if condition.lastDocumentedDate && condition.lastDocumentedDate !== condition.firstDocumentedDate}
								· {r('lastDocumented')}: {condition.lastDocumentedDate}{/if}
						</p>
						<SourceList sources={condition.sources} lang={data.lang} />
					</li>
				{/each}
			</ul>
		{:else}
			<p class="mt-3 text-sm text-[var(--sc-muted)]">{r('noConditions')}</p>
		{/if}
	</Card>
</div>

<p class="mt-4 text-xs text-[var(--sc-muted)]">{t(common, 'noAdvice', data.lang)}</p>
