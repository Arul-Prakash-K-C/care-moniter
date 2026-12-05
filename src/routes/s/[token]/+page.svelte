<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import type { SubmitFunction } from '@sveltejs/kit';
	import BriefView from '$lib/components/brief/BriefView.svelte';
	import Button from '$lib/components/ui/button.svelte';
	import { t } from '$lib/i18n';
	import { clinician } from '$lib/i18n/share';
	import type { FactRef } from '$lib/types/care';

	let { data, form } = $props();

	const l = (key: keyof typeof clinician) => t(clinician, key, data.lang);
	const when = (iso: string) =>
		new Date(iso).toLocaleString(data.lang === 'ta' ? 'ta-IN' : 'en-IN', {
			dateStyle: 'medium',
			timeStyle: 'short'
		});

	let pin = $state('');
	let checking = $state(false);
	let reviewing = $state(false);
	let sending = $state(false);
	let networkError = $state('');

	const pinMessage = $derived.by(() => {
		if (form && 'sessionEnded' in form) return l('sessionEnded');
		if (!form || !('pinError' in form)) {
			return !data.unlocked && data.lockedUntil
				? l('locked').replace('{time}', when(data.lockedUntil))
				: '';
		}
		if (form.pinError === 'wrong') return l('wrongPin').replace('{n}', String(form.remaining));
		if (form.pinError === 'locked' && form.lockedUntil)
			return l('locked').replace('{time}', when(form.lockedUntil));
		if (form.pinError === 'rate_limited') return l('rateLimited');
		return l('invalidPin');
	});

	function track(setPending: (value: boolean) => void): SubmitFunction {
		return () => {
			networkError = '';
			setPending(true);
			return async ({ result, update }) => {
				setPending(false);
				if (result.type === 'error') networkError = l('actionFailed');
				if (result.type !== 'success') pin = '';
				await update({ reset: result.type === 'success' });
			};
		};
	}

	function press(digit: string) {
		if (pin.length < 4) pin += digit;
	}

	const langHref = $derived(`${page.url.pathname}?lang=${data.lang === 'ta' ? 'en' : 'ta'}`);

	function sourceHref(ref: FactRef) {
		if (!data.unlocked) return null;
		const id = data.pageIds[`${ref.documentId}:${ref.pageNo}`];
		return id ? `/s/${data.token}/file/${id}` : null;
	}
</script>

<svelte:head>
	<title>{l('title')} · CareThread</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- same-page language toggle. -->
<main
	class="mx-auto w-full max-w-3xl space-y-4 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6"
>
	<header class="flex flex-wrap items-center justify-between gap-2">
		<div>
			<span class="text-sm font-extrabold text-[var(--sc-primary)]">CareThread</span>
			<h1 class="text-xl font-bold">{l('title')}</h1>
		</div>
		<a
			href={langHref}
			class="inline-flex min-h-11 items-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold"
			lang={data.lang === 'ta' ? 'en' : 'ta'}>{data.lang === 'ta' ? 'English' : 'தமிழ்'}</a
		>
	</header>

	{#if networkError}
		<p
			class="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
			role="alert"
		>
			{networkError}
		</p>
	{/if}

	{#if !data.unlocked}
		<form
			method="POST"
			action="?/pin&lang={data.lang}"
			class="mx-auto max-w-xs space-y-4 rounded-2xl border border-[var(--sc-border)] bg-white p-5"
			use:enhance={track((value) => (checking = value))}
		>
			<div>
				<h2 class="text-lg font-bold">{l('enterPin')}</h2>
				<p class="text-sm text-[var(--sc-muted)]">{l('pinHint')}</p>
			</div>
			<input
				name="pin"
				bind:value={pin}
				inputmode="numeric"
				autocomplete="one-time-code"
				pattern={'[0-9]{4}'}
				maxlength="4"
				required
				aria-label={l('enterPin')}
				class="w-full rounded-lg border-slate-300 py-3 text-center font-mono text-3xl tracking-[0.5em]"
			/>
			{#if pinMessage}
				<p class="text-sm font-semibold text-[var(--ct-alert)]" role="alert">{pinMessage}</p>
			{/if}
			<div class="grid grid-cols-3 gap-2">
				{#each ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as digit (digit)}
					<button
						type="button"
						class="min-h-14 rounded-lg border border-slate-200 bg-slate-50 text-xl font-semibold active:bg-slate-200"
						onclick={() => press(digit)}>{digit}</button
					>
				{/each}
				<button
					type="button"
					class="min-h-14 rounded-lg text-sm font-semibold text-slate-600"
					onclick={() => (pin = '')}>{l('clear')}</button
				>
				<button
					type="button"
					class="min-h-14 rounded-lg border border-slate-200 bg-slate-50 text-xl font-semibold active:bg-slate-200"
					onclick={() => press('0')}>0</button
				>
				<span></span>
			</div>
			<Button type="submit" size="lg" class="w-full" disabled={checking || pin.length !== 4}>
				{checking ? l('checking') : l('open')}
			</Button>
		</form>
	{:else}
		<p class="text-xs text-[var(--sc-muted)]">
			{l('frozen').replace('{date}', when(data.brief.header.generatedAt))}
		</p>
		{#if form && 'sessionEnded' in form}
			<p class="text-sm font-semibold text-[var(--ct-alert)]" role="alert">{l('sessionEnded')}</p>
		{/if}

		<BriefView brief={data.brief} {sourceHref} lang={data.lang} />

		<section class="space-y-3 rounded-xl border border-[var(--sc-border)] bg-white p-4">
			{#if form && 'reviewed' in form}
				<p class="text-sm font-semibold text-teal-800" role="status">{l('reviewed')}</p>
			{:else}
				<form
					method="POST"
					action="?/review&lang={data.lang}"
					use:enhance={track((value) => (reviewing = value))}
				>
					<Button type="submit" size="lg" class="w-full sm:w-auto" disabled={reviewing}>
						{reviewing ? l('saving') : l('markReviewed')}
					</Button>
				</form>
			{/if}
		</section>

		<section
			class="rounded-xl border border-[var(--sc-border)] bg-white p-4"
			aria-labelledby="note-heading"
		>
			<h2 id="note-heading" class="mb-3 font-bold">{l('noteTitle')}</h2>
			{#if form && 'noteSent' in form}
				<p class="mb-3 text-sm font-semibold text-teal-800" role="status">{l('noteSent')}</p>
			{/if}
			<form
				method="POST"
				action="?/note&lang={data.lang}"
				enctype="multipart/form-data"
				class="space-y-3"
				use:enhance={track((value) => (sending = value))}
			>
				<label class="block">
					<span class="mb-1 block text-sm font-semibold">{l('noteText')}</span>
					<textarea
						name="text"
						required
						maxlength="1000"
						rows="4"
						class="w-full rounded-lg border-slate-300 px-3 py-2 text-base"></textarea>
				</label>
				<label class="block">
					<span class="mb-1 block text-sm font-semibold">{l('noteAuthor')}</span>
					<input
						name="authorLabel"
						maxlength="60"
						placeholder={l('noteAuthorHint')}
						class="w-full rounded-lg border-slate-300 px-3 py-3 text-base"
					/>
				</label>
				<label class="block">
					<span class="mb-1 block text-sm font-semibold">{l('noteFile')}</span>
					<input
						name="file"
						type="file"
						accept="application/pdf,image/jpeg,image/png,image/webp"
						class="block min-h-11 w-full text-sm"
					/>
				</label>
				{#if form && 'noteError' in form}
					<p class="text-sm font-semibold text-[var(--ct-alert)]" role="alert">{form.noteError}</p>
				{/if}
				<Button type="submit" size="lg" class="w-full sm:w-auto" disabled={sending}>
					{sending ? l('sending') : l('sendNote')}
				</Button>
			</form>
		</section>
	{/if}
</main>
