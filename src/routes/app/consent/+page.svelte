<script lang="ts">
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';
	import Button from '$lib/components/ui/button.svelte';
	import Card from '$lib/components/ui/card.svelte';
	import Modal from '$lib/components/ui/modal.svelte';
	import PageContainer from '$lib/components/ui/page-container.svelte';
	import PageHeader from '$lib/components/ui/page-header.svelte';
	import { t } from '$lib/i18n';
	import { circle } from '$lib/i18n/circle';
	import ConsentForms from './ConsentForms.svelte';

	let { data } = $props();
	const tr = (key: keyof typeof circle) => t(circle, key, data.lang);
	const formatDate = (value: Date | string | null) =>
		value
			? new Date(value).toLocaleString(data.lang === 'ta' ? 'ta-IN' : 'en-IN', {
					day: 'numeric',
					month: 'short',
					year: 'numeric',
					hour: 'numeric',
					minute: '2-digit'
				})
			: '';
	const methodText = (row: { method: string; guardianRelation: string | null }) =>
		row.method === 'patient_otp'
			? tr('byPatient')
			: tr('byGuardian').replace('{relation}', row.guardianRelation ?? '');

	let modalOpen = $state(false);
	let pending = $state(false);
	let errorMessage = $state('');
	let notice = $state('');

	const withdraw: SubmitFunction = () => {
		pending = true;
		errorMessage = '';
		return async ({ result, update }) => {
			pending = false;
			if (result.type === 'failure') {
				errorMessage = String(result.data?.message ?? tr('genericError'));
				return;
			}
			if (result.type === 'error') {
				errorMessage = tr('genericError');
				return;
			}
			if (result.type === 'success')
				notice = tr('withdrawDone').replace('{n}', String(result.data?.sharesRevoked ?? 0));
			modalOpen = false;
			await update();
		};
	};
</script>

<svelte:head><title>{tr('consentTitle')} · CareThread</title></svelte:head>

<PageContainer>
	<PageHeader title={tr('consentTitle')} />
	{#if notice}
		<p role="status" class="rounded-lg bg-teal-50 p-3 text-sm text-teal-900">{notice}</p>
	{/if}
	<div class="grid gap-6 lg:grid-cols-2">
		<Card>
			<h2 class="mb-3 text-base font-bold">{tr('consentCurrent')}</h2>
			{#if data.current}
				<dl class="space-y-2 text-sm">
					<div class="flex flex-wrap justify-between gap-2">
						<dt class="text-[var(--sc-muted)]">{tr('consentBy')}</dt>
						<dd class="font-semibold">{methodText(data.current)}</dd>
					</div>
					<div class="flex flex-wrap justify-between gap-2">
						<dt class="text-[var(--sc-muted)]">{tr('grantedOn')}</dt>
						<dd>{formatDate(data.current.grantedAt)}</dd>
					</div>
					<div class="flex flex-wrap justify-between gap-2">
						<dt class="text-[var(--sc-muted)]">{tr('policy')}</dt>
						<dd>{data.current.policyVersion}</dd>
					</div>
				</dl>
				{#if data.canManage}
					<p class="mt-4 text-sm text-[var(--sc-muted)]">{tr('withdrawWarn')}</p>
					<Button
						variant="danger"
						class="mt-3 w-full sm:w-auto"
						onclick={() => {
							errorMessage = '';
							modalOpen = true;
						}}>{tr('withdraw')}</Button
					>
				{/if}
			{:else}
				<p class="mb-4 text-sm font-semibold text-[var(--ct-alert)]">{tr('consentNone')}</p>
				{#if data.canManage}
					<ConsentForms
						lang={data.lang}
						onrecorded={() => {
							notice = tr('consentRecorded');
						}}
					/>
				{/if}
			{/if}
			{#if !data.canManage}
				<p class="mt-4 text-sm text-[var(--sc-muted)]">{tr('ownerOnlyConsent')}</p>
			{/if}
		</Card>
		<Card>
			<h2 class="mb-3 text-base font-bold">{tr('history')}</h2>
			<ul class="divide-y divide-[var(--sc-border)]">
				{#each data.history as row (row.id)}
					<li class="py-3 text-sm">
						<p class="font-semibold">
							{row.status === 'granted' ? tr('consentGranted') : tr('consentWithdrawn')} · {methodText(
								row
							)}
						</p>
						<p class="text-[var(--sc-muted)]">
							{tr('grantedOn')}: {formatDate(row.grantedAt)}
							{#if row.withdrawnAt}· {tr('withdrawnOn')}: {formatDate(row.withdrawnAt)}{/if}
							· {tr('policy')}
							{row.policyVersion}
						</p>
					</li>
				{/each}
			</ul>
		</Card>
	</div>
</PageContainer>

<Modal bind:open={modalOpen} dismissible={!pending} title={tr('withdraw')}>
	<p class="text-sm">{tr('withdrawWarn')}</p>
	{#if errorMessage}
		<p role="alert" class="mt-3 text-sm font-semibold text-rose-700">{errorMessage}</p>
	{/if}
	{#snippet footer()}
		<Button variant="secondary" disabled={pending} onclick={() => (modalOpen = false)}
			>{tr('cancel')}</Button
		>
		<form method="POST" action="?/withdraw" use:enhance={withdraw}>
			<Button type="submit" variant="danger" disabled={pending}>
				{pending ? tr('withdrawing') : tr('withdraw')}
			</Button>
		</form>
	{/snippet}
</Modal>
