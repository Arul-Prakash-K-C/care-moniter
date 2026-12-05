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
	import Reverify from './Reverify.svelte';

	let { data } = $props();
	const tr = (key: keyof typeof circle) => t(circle, key, data.lang);

	// Language
	let langPending = $state(false);
	let langMessage = $state('');
	let langError = $state('');
	const saveLanguage: SubmitFunction = () => {
		langPending = true;
		langMessage = '';
		langError = '';
		return async ({ result, update }) => {
			langPending = false;
			if (result.type === 'failure' || result.type === 'error') {
				langError =
					result.type === 'failure'
						? String(result.data?.message ?? tr('genericError'))
						: tr('genericError');
				return;
			}
			await update();
			langMessage = tr('languageSaved');
		};
	};

	// Export
	let exportPending = $state(false);
	let exportMessage = $state('');
	let exportError = $state('');
	let exportReverify = $state(false);
	async function runExport() {
		exportPending = true;
		exportMessage = '';
		exportError = '';
		try {
			const response = await fetch('/app/settings/export', {
				method: 'POST',
				body: new FormData()
			});
			if (!response.ok) {
				const body = await response.json().catch(() => ({}));
				if (body.reverify) exportReverify = true;
				else exportError = body.message ?? tr('genericError');
				return;
			}
			const blob = await response.blob();
			const name =
				/filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '')?.[1] ??
				'carethread-export.zip';
			const url = URL.createObjectURL(blob);
			const link = document.createElement('a');
			link.href = url;
			link.download = name;
			link.click();
			setTimeout(() => URL.revokeObjectURL(url), 10_000);
			exportMessage = tr('exportDone');
		} catch {
			exportError = tr('networkError');
		} finally {
			exportPending = false;
		}
	}

	// Delete
	let deleteOpen = $state(false);
	let deletePending = $state(false);
	let deleteError = $state('');
	let deleteReverify = $state(false);
	let confirmText = $state('');
	const deleteCircle: SubmitFunction = () => {
		deletePending = true;
		deleteError = '';
		return async ({ result, update }) => {
			deletePending = false;
			if (result.type === 'failure') {
				if (result.data?.reverify) deleteReverify = true;
				else deleteError = String(result.data?.message ?? tr('genericError'));
				return;
			}
			if (result.type === 'error') {
				deleteError = tr('genericError');
				return;
			}
			deleteOpen = false;
			await update();
		};
	};
</script>

<svelte:head><title>{tr('settingsTitle')} · CareThread</title></svelte:head>

<PageContainer>
	<PageHeader title={tr('settingsTitle')} />
	<div class="grid gap-6 lg:grid-cols-2">
		<Card>
			<h2 class="mb-1 text-base font-bold">{tr('language')}</h2>
			<p class="mb-3 text-sm text-[var(--sc-muted)]">{tr('languageHelp')}</p>
			<form method="POST" action="?/language" use:enhance={saveLanguage} class="flex gap-2">
				<Button
					type="submit"
					name="lang"
					value="en"
					variant={data.lang === 'en' ? 'primary' : 'secondary'}
					aria-pressed={data.lang === 'en'}
					disabled={langPending}>English</Button
				>
				<Button
					type="submit"
					name="lang"
					value="ta"
					variant={data.lang === 'ta' ? 'primary' : 'secondary'}
					aria-pressed={data.lang === 'ta'}
					disabled={langPending}>தமிழ்</Button
				>
			</form>
			{#if langMessage}<p role="status" class="mt-2 text-sm text-teal-800">{langMessage}</p>{/if}
			{#if langError}<p role="alert" class="mt-2 text-sm font-semibold text-rose-700">
					{langError}
				</p>{/if}
		</Card>

		<Card>
			<h2 class="mb-1 text-base font-bold">{tr('exportTitle')}</h2>
			<p class="mb-3 text-sm text-[var(--sc-muted)]">{tr('exportHelp')}</p>
			{#if data.canManageData}
				{#if exportReverify && (data.user.phone || data.user.email)}
					<Reverify
						lang={data.lang}
						phone={data.user.phone}
						email={data.user.email}
						onverified={() => {
							exportReverify = false;
							void runExport();
						}}
					/>
				{:else}
					<Button onclick={runExport} disabled={exportPending} class="w-full sm:w-auto">
						{exportPending ? tr('exporting') : tr('exportButton')}
					</Button>
				{/if}
				{#if exportMessage}<p role="status" class="mt-2 text-sm text-teal-800">
						{exportMessage}
					</p>{/if}
				{#if exportError}<p role="alert" class="mt-2 text-sm font-semibold text-rose-700">
						{exportError}
					</p>{/if}
			{:else}
				<p class="text-sm text-[var(--sc-muted)]">{tr('ownerOnlyData')}</p>
			{/if}
		</Card>

		<Card class="lg:col-span-2">
			<h2 class="mb-1 text-base font-bold text-rose-700">{tr('deleteTitle')}</h2>
			<p class="mb-3 text-sm text-[var(--sc-muted)]">{tr('deleteHelp')}</p>
			{#if data.canManageData}
				<Button
					variant="danger"
					class="w-full sm:w-auto"
					onclick={() => {
						deleteError = '';
						confirmText = '';
						deleteOpen = true;
					}}>{tr('deleteButton')}</Button
				>
			{:else}
				<p class="text-sm text-[var(--sc-muted)]">{tr('ownerOnlyData')}</p>
			{/if}
		</Card>
	</div>
</PageContainer>

<Modal bind:open={deleteOpen} dismissible={!deletePending} title={tr('deleteTitle')}>
	<form
		id="delete-form"
		method="POST"
		action="?/delete"
		use:enhance={deleteCircle}
		class="space-y-3"
	>
		<p class="text-sm">{tr('deleteHelp')}</p>
		<label class="block">
			<span class="mb-1 block text-sm font-semibold">{tr('deleteTypeConfirm')}</span>
			<input
				class="w-full rounded-lg border-slate-300 px-3 py-3 text-base"
				name="confirm"
				autocomplete="off"
				bind:value={confirmText}
			/>
		</label>
		{#if deleteReverify && (data.user.phone || data.user.email)}
			<Reverify
				lang={data.lang}
				phone={data.user.phone}
				email={data.user.email}
				onverified={() => {
					deleteReverify = false;
					deleteError = tr('verified');
				}}
			/>
		{/if}
		{#if deleteError}
			<p role="alert" class="text-sm font-semibold text-rose-700">{deleteError}</p>
		{/if}
	</form>
	{#snippet footer()}
		<Button variant="secondary" disabled={deletePending} onclick={() => (deleteOpen = false)}
			>{tr('cancel')}</Button
		>
		<Button
			type="submit"
			form="delete-form"
			variant="danger"
			disabled={deletePending || confirmText.trim() !== 'DELETE' || deleteReverify}
		>
			{deletePending ? tr('deleting') : tr('deleteButton')}
		</Button>
	{/snippet}
</Modal>
