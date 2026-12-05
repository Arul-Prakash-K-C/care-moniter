<script lang="ts">
	import { CreditCard, ExternalLink, Image as ImageIcon, Power, RotateCw } from '@lucide/svelte';
	import { enhance } from '$app/forms';
	import { postForFile, saveBlob } from '$lib/components/brief/download';
	import { renderLockScreen } from '$lib/components/brief/lock-screen';
	import Button from '$lib/components/ui/button.svelte';
	import Card from '$lib/components/ui/card.svelte';
	import PageHeader from '$lib/components/ui/page-header.svelte';
	import { t } from '$lib/i18n';
	import { briefText } from '$lib/i18n/brief';
	import type { SubmitFunction } from '@sveltejs/kit';

	let { data, form } = $props();
	const l = (key: keyof typeof briefText) => t(briefText, key, data.lang);
	const fieldLabel = (field: string) => l(`f_${field}` as keyof typeof briefText);
	const when = (iso: string) =>
		new Date(iso).toLocaleString(data.lang === 'ta' ? 'ta-IN' : 'en-IN', {
			dateStyle: 'medium',
			timeStyle: 'short',
			timeZone: 'Asia/Kolkata'
		});

	let busy = $state<string | null>(null);
	let outputBusy = $state<'png' | 'pdf' | null>(null);
	let outputError = $state('');

	const issued = $derived(form && 'issued' in form ? form.issued : null);
	const actionError = $derived(form && 'error' in form ? form.error : '');
	const chosen = $derived(data.card?.fields ?? data.defaultFields);

	const submit =
		(name: string): SubmitFunction =>
		() => {
			busy = name;
			outputError = '';
			return async ({ update }) => {
				await update({ reset: false });
				busy = null;
			};
		};

	async function lockScreen() {
		if (!issued || !data.card) return;
		outputBusy = 'png';
		outputError = '';
		try {
			saveBlob(await renderLockScreen(data.card.snapshot, issued.qr), 'emergency-card.png');
		} catch {
			outputError = l('failed');
		} finally {
			outputBusy = null;
		}
	}

	async function walletPdf() {
		if (!issued) return;
		outputBusy = 'pdf';
		const body = new FormData();
		body.append('token', issued.token);
		outputError =
			(await postForFile(
				'/app/emergency-card/wallet',
				body,
				'emergency-wallet-card.pdf',
				l('failed')
			)) ?? '';
		outputBusy = null;
	}
</script>

<svelte:head><title>{l('cardTitle')} · CareThread</title></svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- the card link is built from a fresh token. -->

<div class="space-y-4">
	<PageHeader kicker={l('cardKicker')} title={l('cardTitle')} />
	<p class="max-w-2xl text-sm text-[var(--sc-muted)]">{l('cardIntro')}</p>

	{#if actionError}<p class="text-sm text-rose-700" role="alert">{actionError}</p>{/if}

	{#if issued}
		<Card class="space-y-3 border-teal-300">
			<div class="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
				<img
					src={issued.qr}
					alt="QR code for the emergency card"
					width="200"
					height="200"
					class="rounded-lg border"
				/>
				<div class="space-y-2 text-sm">
					<p class="font-semibold text-[var(--ct-alert)]">{l('qrOnce')}</p>
					<a
						href={issued.url}
						target="_blank"
						rel="noreferrer"
						class="inline-flex min-h-11 items-center gap-1 font-semibold break-all text-[var(--sc-primary)] underline"
						><ExternalLink size={14} />{l('openCard')}</a
					>
					<div class="flex flex-wrap gap-2">
						<Button variant="secondary" onclick={lockScreen} disabled={outputBusy !== null}>
							<ImageIcon size={16} />{outputBusy === 'png' ? l('generating') : l('lockScreen')}
						</Button>
						<Button variant="secondary" onclick={walletPdf} disabled={outputBusy !== null}>
							<CreditCard size={16} />{outputBusy === 'pdf' ? l('generating') : l('walletPdf')}
						</Button>
					</div>
					{#if outputError}<p class="text-rose-700" role="alert">{outputError}</p>{/if}
				</div>
			</div>
		</Card>
	{/if}

	<div class="grid gap-4 lg:grid-cols-2 lg:items-start">
		<Card class="space-y-3">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<h2 class="font-bold">{l('status')}</h2>
				{#if data.card}
					<span
						class="rounded-full px-3 py-1 text-xs font-bold {data.card.enabled
							? 'bg-emerald-50 text-emerald-700'
							: 'bg-slate-100 text-slate-600'}">{data.card.enabled ? l('on') : l('off')}</span
					>
				{/if}
			</div>
			{#if !data.card}
				<p class="text-sm text-[var(--sc-muted)]">{l('noCard')}</p>
			{:else}
				{#if !data.card.enabled}<p class="text-sm">{l('disabled')}</p>{/if}
				<p class="text-xs text-[var(--sc-muted)]">
					{l('snapshotFrom')}: {when(data.card.snapshot.generatedAt)}
				</p>
				{#if data.canEdit}
					<p class="text-xs text-[var(--sc-muted)]">{l('rotateHelp')}</p>
					<div class="flex flex-wrap gap-2">
						{#if data.card.enabled}
							<form method="POST" action="?/rotate" use:enhance={submit('rotate')}>
								<Button type="submit" variant="secondary" disabled={busy !== null}>
									<RotateCw size={16} />{busy === 'rotate' ? l('saving') : l('rotate')}
								</Button>
							</form>
							<form method="POST" action="?/disable" use:enhance={submit('disable')}>
								<Button type="submit" variant="danger" disabled={busy !== null}>
									<Power size={16} />{busy === 'disable' ? l('saving') : l('disable')}
								</Button>
							</form>
						{:else}
							<form method="POST" action="?/enable" use:enhance={submit('enable')}>
								<Button type="submit" disabled={busy !== null}>
									<Power size={16} />{busy === 'enable' ? l('saving') : l('enable')}
								</Button>
							</form>
						{/if}
					</div>
				{/if}
			{/if}
			{#if data.views.length || data.card}
				<h3 class="pt-2 text-sm font-bold">{l('views')}</h3>
				{#if data.views.length}
					<ul class="divide-y divide-[var(--sc-border)] text-sm">
						{#each data.views as view, i (i)}
							<li class="py-1.5">{when(view.at)} · {view.device}</li>
						{/each}
					</ul>
				{:else}
					<p class="text-sm text-[var(--sc-muted)]">{l('noViews')}</p>
				{/if}
			{/if}
		</Card>

		<Card class="space-y-3">
			<h2 class="font-bold">{l('fields')}</h2>
			{#if data.canEdit}
				<form method="POST" action="?/save" use:enhance={submit('save')} class="space-y-2">
					<ul class="divide-y divide-[var(--sc-border)]">
						{#each data.allFields as field (field)}
							<li>
								<label class="flex min-h-11 items-center gap-3 text-sm">
									<input
										type="checkbox"
										name="field"
										value={field}
										checked={chosen.includes(field)}
										class="h-5 w-5 rounded"
									/>
									{fieldLabel(field)}
								</label>
							</li>
						{/each}
					</ul>
					{#if form?.action === 'save' && 'saved' in form && !issued}
						<p class="text-sm text-emerald-700" role="status">{l('cardSaved')}</p>
					{/if}
					<Button type="submit" disabled={busy !== null} class="w-full">
						{busy === 'save' ? l('saving') : data.card ? l('saveCard') : l('createCard')}
					</Button>
				</form>
			{:else}
				<p class="text-sm text-[var(--sc-muted)]">{l('ownerOnly')}</p>
				{#if data.card}
					<ul class="list-disc pl-5 text-sm">
						{#each data.card.fields as field (field)}<li>{fieldLabel(field)}</li>{/each}
					</ul>
				{/if}
			{/if}
		</Card>
	</div>
</div>
