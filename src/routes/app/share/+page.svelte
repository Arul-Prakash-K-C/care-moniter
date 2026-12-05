<script lang="ts">
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';
	import PageHeader from '$lib/components/ui/page-header.svelte';
	import Card from '$lib/components/ui/card.svelte';
	import Button from '$lib/components/ui/button.svelte';
	import { t } from '$lib/i18n';
	import { share } from '$lib/i18n/share';

	let { data, form } = $props();

	const l = (key: keyof typeof share) => t(share, key, data.lang);
	const when = (iso: string) =>
		new Date(iso).toLocaleString(data.lang === 'ta' ? 'ta-IN' : 'en-IN', {
			dateStyle: 'medium',
			timeStyle: 'short'
		});

	let creating = $state(false);
	let revokingId = $state<string | null>(null);
	let marking = $state(false);
	let networkError = $state('');
	let copyState = $state<'idle' | 'copied' | 'failed'>('idle');
	let dismissed = $state<string | null>(null);

	const created = $derived(form && 'created' in form ? form.created : null);
	const formError = $derived(form && 'error' in form ? form.error : '');

	/** Runs `setPending(true)` while the request is in flight and reports network failures. */
	function pending(setPending: (value: boolean) => void, confirmText?: string): SubmitFunction {
		return ({ cancel }) => {
			if (confirmText && !confirm(confirmText)) return cancel();
			networkError = '';
			setPending(true);
			return async ({ result, update }) => {
				setPending(false);
				if (result.type === 'error') networkError = l('actionFailed');
				await update({ reset: result.type === 'success' });
			};
		};
	}

	async function copy(url: string) {
		try {
			await navigator.clipboard.writeText(url);
			copyState = 'copied';
		} catch {
			copyState = 'failed';
		}
	}

	const statusLabel = {
		active: 'statusActive',
		expired: 'statusExpired',
		revoked: 'statusRevoked',
		locked: 'statusLocked'
	} as const;
	const eventLabel = (event: string) => l(`event_${event}` as keyof typeof share);
</script>

<svelte:head><title>{l('title')} · CareThread</title></svelte:head>

<div class="space-y-5">
	<PageHeader title={l('title')} />
	<p class="text-sm text-[var(--sc-muted)]">{l('intro')}</p>

	{#if networkError || formError}
		<p
			class="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
			role="alert"
		>
			{formError || networkError}
		</p>
	{/if}

	{#if created && dismissed !== created.id}
		<Card class="border-teal-300">
			<h2 class="text-lg font-bold">{l('createdTitle')}</h2>
			<p class="mt-1 text-sm text-[var(--sc-muted)]">{l('createdHint')}</p>
			<div class="mt-4 grid gap-4 lg:grid-cols-[auto_1fr] lg:items-center">
				<img
					src={created.qr}
					alt="QR code for the share link"
					class="mx-auto aspect-square w-full max-w-72 rounded-lg border border-[var(--sc-border)]"
				/>
				<div class="space-y-3">
					<div>
						<span class="text-sm text-[var(--sc-muted)]">{l('pin')}</span>
						<p class="font-mono text-4xl font-bold tracking-[0.4em]" aria-live="polite">
							{created.pin}
						</p>
					</div>
					<input
						class="w-full rounded-lg border-slate-300 px-3 py-3 font-mono text-base"
						readonly
						value={created.url}
						aria-label="Share link"
						onfocus={(event) => event.currentTarget.select()}
					/>
					<p class="text-sm">
						{l('expiresAt')}: {when(created.expiresAt)}
					</p>
					<div class="flex flex-wrap gap-2">
						<Button onclick={() => copy(created.url)}>{l('copyLink')}</Button>
						<Button variant="secondary" onclick={() => (dismissed = created.id)}>{l('done')}</Button
						>
					</div>
					{#if copyState !== 'idle'}
						<p class="text-sm" role="status">
							{copyState === 'copied' ? l('copied') : l('copyFailed')}
						</p>
					{/if}
				</div>
			</div>
		</Card>
	{/if}

	<div class="grid gap-5 lg:grid-cols-2 lg:items-start">
		<Card>
			<h2 class="mb-3 text-lg font-bold">{l('newShare')}</h2>
			<form
				method="POST"
				action="?/create"
				class="space-y-4"
				use:enhance={pending((value) => {
					creating = value;
					copyState = 'idle';
				})}
			>
				<label class="block">
					<span class="mb-1 block text-sm font-semibold">{l('label')}</span>
					<input
						name="label"
						maxlength="80"
						placeholder={l('labelHint')}
						class="w-full rounded-lg border-slate-300 px-3 py-3 text-base"
					/>
				</label>
				<fieldset>
					<legend class="mb-1 text-sm font-semibold">{l('scope')}</legend>
					<label class="flex min-h-11 items-center gap-3">
						<input type="radio" name="scope" value="brief" checked class="size-5" />
						<span>{l('scopeBrief')}</span>
					</label>
					<label class="flex min-h-11 items-center gap-3">
						<input
							type="radio"
							name="scope"
							value="brief_and_documents"
							class="size-5"
							disabled={!data.canShareDocuments}
						/>
						<span class:text-slate-400={!data.canShareDocuments}>{l('scopeDocs')}</span>
					</label>
					{#if !data.canShareDocuments}
						<p class="text-xs text-[var(--sc-muted)]">{l('scopeDocsOwnerOnly')}</p>
					{/if}
				</fieldset>
				<label class="block">
					<span class="mb-1 block text-sm font-semibold">{l('expiry')}</span>
					<select name="expiry" class="w-full rounded-lg border-slate-300 px-3 py-3 text-base">
						<option value="4h">{l('expiry4h')}</option>
						<option value="24h" selected>{l('expiry24h')}</option>
						<option value="7d">{l('expiry7d')}</option>
					</select>
				</label>
				<Button type="submit" size="lg" class="w-full" disabled={creating}>
					{creating ? l('creating') : l('create')}
				</Button>
			</form>
		</Card>

		{#if data.canSeeLog}
			<Card>
				<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
					<h2 class="text-lg font-bold">{l('alerts')}</h2>
					{#if data.alerts.some((alert) => alert.unread)}
						<form
							method="POST"
							action="?/markAlertsRead"
							use:enhance={pending((value) => (marking = value))}
						>
							<Button type="submit" variant="secondary" disabled={marking}>
								{marking ? l('marking') : l('markRead')}
							</Button>
						</form>
					{/if}
				</div>
				{#if data.alerts.length}
					<ul class="divide-y divide-[var(--sc-border)]">
						{#each data.alerts as alert (alert.id)}
							<li class="py-2 text-sm">
								{#if alert.unread}
									<span
										class="mr-1 rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800"
										>{l('unread')}</span
									>
								{/if}
								{alert.message}
								<span class="block text-xs text-[var(--sc-muted)]">{when(alert.createdAt)}</span>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="text-sm text-[var(--sc-muted)]">{l('noAlerts')}</p>
				{/if}
			</Card>
		{/if}
	</div>

	<section aria-labelledby="shares-heading" class="space-y-3">
		<h2 id="shares-heading" class="text-lg font-bold">{l('shares')}</h2>
		{#if data.shares.length === 0}
			<p class="text-sm text-[var(--sc-muted)]">{l('noShares')}</p>
		{/if}
		<ul class="grid gap-3 lg:grid-cols-2">
			{#each data.shares as item (item.id)}
				<li>
					<Card>
						<div class="flex flex-wrap items-start justify-between gap-2">
							<div class="min-w-0">
								<h3 class="font-bold break-words">{item.label || l('untitled')}</h3>
								<p class="text-sm text-[var(--sc-muted)]">
									{item.scope === 'brief' ? l('scopeBrief') : l('scopeDocs')}
								</p>
								<p class="text-sm">{l('expiresAt')}: {when(item.expiresAt)}</p>
							</div>
							<span
								class="rounded-full border px-2 py-0.5 text-xs font-semibold {item.status ===
								'active'
									? 'border-teal-200 bg-teal-50 text-teal-800'
									: item.status === 'locked'
										? 'border-rose-200 bg-rose-50 text-[var(--ct-alert)]'
										: 'border-slate-200 bg-slate-50 text-slate-600'}"
							>
								{l(statusLabel[item.status])}
							</span>
						</div>
						{#if data.canRevoke && item.status !== 'revoked' && item.status !== 'expired'}
							<form
								method="POST"
								action="?/revoke"
								class="mt-3"
								use:enhance={pending(
									(value) => (revokingId = value ? item.id : null),
									l('revokeConfirm')
								)}
							>
								<input type="hidden" name="shareId" value={item.id} />
								<Button type="submit" variant="danger" disabled={revokingId === item.id}>
									{revokingId === item.id ? l('revoking') : l('revoke')}
								</Button>
							</form>
						{/if}
						{#if data.canSeeLog}
							<details class="mt-3">
								<summary class="flex min-h-11 cursor-pointer items-center text-sm font-semibold">
									{l('accessLog')} ({item.events.length})
								</summary>
								{#if item.events.length}
									<ul class="divide-y divide-[var(--sc-border)] text-sm">
										{#each item.events as entry, i (i)}
											<li class="flex justify-between gap-3 py-1.5">
												<span>{eventLabel(entry.event)}</span>
												<span class="text-[var(--sc-muted)]">{when(entry.at)}</span>
											</li>
										{/each}
									</ul>
								{:else}
									<p class="text-sm text-[var(--sc-muted)]">{l('noAccess')}</p>
								{/if}
							</details>
						{/if}
					</Card>
				</li>
			{/each}
		</ul>
	</section>
</div>
