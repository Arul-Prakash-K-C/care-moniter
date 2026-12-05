<script lang="ts">
	import { Download, Mic, RefreshCw } from '@lucide/svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import BriefView from '$lib/components/brief/BriefView.svelte';
	import VoiceRecorder from '$lib/components/brief/VoiceRecorder.svelte';
	import { postForFile } from '$lib/components/brief/download';
	import Button from '$lib/components/ui/button.svelte';
	import Card from '$lib/components/ui/card.svelte';
	import PageHeader from '$lib/components/ui/page-header.svelte';
	import { t } from '$lib/i18n';
	import { briefText } from '$lib/i18n/brief';
	import type { FactRef } from '$lib/types/care';

	let { data, form } = $props();
	const l = (key: keyof typeof briefText) => t(briefText, key, data.lang);
	const sourceHref = (ref: FactRef) => `/app/documents/${ref.documentId}?page=${ref.pageNo}`;

	// Form fields start from the last saved note and then belong to the caregiver while editing.
	const initial = () => ({ note: data.note, lang: data.lang });
	let transcript = $state(initial().note?.transcript ?? '');
	let noteLanguage = $state(initial().note?.language ?? initial().lang);
	let lastSeenNormal = $state(initial().note?.lastSeenNormal ?? '');
	let savingNote = $state(false);
	let savingPins = $state(false);
	let refreshing = $state(false);
	let pdfBusy = $state(false);
	let pdfError = $state('');
	let pdfForm: HTMLFormElement | undefined = $state();

	const noteError = $derived(form?.action === 'saveNote' && 'error' in form ? form.error : '');
	const noteSaved = $derived(form?.action === 'saveNote' && 'saved' in form);
	const pinError = $derived(form?.action === 'pinTests' && 'error' in form ? form.error : '');
	const pinsSaved = $derived(form?.action === 'pinTests' && 'saved' in form);
	const savedAt = $derived(
		data.note
			? new Date(data.note.savedAt).toLocaleString(data.lang === 'ta' ? 'ta-IN' : 'en-IN', {
					dateStyle: 'medium',
					timeStyle: 'short',
					timeZone: 'Asia/Kolkata'
				})
			: null
	);

	function addTranscript(text: string) {
		transcript = transcript.trim() ? `${transcript.trim()}\n${text}` : text;
	}

	async function refresh() {
		refreshing = true;
		try {
			await invalidateAll();
		} finally {
			refreshing = false;
		}
	}

	async function downloadPdf(event: SubmitEvent) {
		event.preventDefault();
		if (!pdfForm) return;
		pdfBusy = true;
		pdfError = '';
		pdfError =
			(await postForFile(
				'/app/brief/pdf',
				new FormData(pdfForm),
				'emergency-brief.pdf',
				l('failed')
			)) ?? '';
		pdfBusy = false;
	}
</script>

<svelte:head><title>{l('title')} · CareThread</title></svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- every href here is a same-app path built in code. -->

<div class="space-y-4">
	<PageHeader kicker={l('kicker')} title={l('title')}>
		{#snippet actions()}
			<Button variant="secondary" href="#tonight"><Mic size={16} />{l('tonight')}</Button>
			<Button variant="secondary" href="#pdf"><Download size={16} />PDF</Button>
		{/snippet}
	</PageHeader>

	<div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
		<section aria-labelledby="preview-title" class="space-y-2">
			<div class="flex items-center justify-between gap-2">
				<h2
					id="preview-title"
					class="text-sm font-bold tracking-wide text-[var(--sc-muted)] uppercase"
				>
					{l('preview')}
				</h2>
				<Button variant="ghost" size="sm" class="min-h-11" onclick={refresh} disabled={refreshing}>
					<RefreshCw size={14} class={refreshing ? 'animate-spin' : ''} />{l('refresh')}
				</Button>
			</div>
			<BriefView brief={data.brief} {sourceHref} lang={data.lang} />
			<p class="text-xs text-[var(--sc-muted)]">{l('noAdvice')}</p>
		</section>

		<aside class="space-y-4 lg:sticky lg:top-6" aria-label={l('prepare')}>
			<Card class="space-y-3">
				<h2 id="tonight" class="scroll-mt-4 font-bold">{l('tonight')}</h2>
				<p class="text-sm text-[var(--sc-muted)]">{l('tonightHelp')}</p>
				<VoiceRecorder
					lang={data.lang}
					configured={data.transcriptionConfigured}
					onTranscript={addTranscript}
				/>
				<form
					method="POST"
					action="?/saveNote"
					class="space-y-3"
					use:enhance={() => {
						savingNote = true;
						return async ({ update }) => {
							await update({ reset: false });
							savingNote = false;
						};
					}}
				>
					<label class="block text-sm">
						<span class="font-semibold">{l('note')}</span>
						<textarea
							name="transcript"
							bind:value={transcript}
							rows="5"
							maxlength="2000"
							placeholder={l('notePlaceholder')}
							class="mt-1 w-full rounded-lg border-slate-300 text-base"></textarea>
					</label>
					<input type="hidden" name="language" value={noteLanguage} />
					<label class="block text-sm">
						<span class="font-semibold">{l('lastSeenNormal')}</span>
						<input
							type="datetime-local"
							name="lastSeenNormal"
							bind:value={lastSeenNormal}
							class="mt-1 min-h-11 w-full rounded-lg border-slate-300 text-base"
							aria-describedby="lsn-help"
						/>
						<span id="lsn-help" class="text-xs text-[var(--sc-muted)]"
							>{l('lastSeenNormalHelp')}</span
						>
					</label>
					<fieldset class="flex gap-4 text-sm">
						<legend class="sr-only">{l('speechLanguage')}</legend>
						<label class="inline-flex min-h-11 items-center gap-2"
							><input type="radio" bind:group={noteLanguage} value="en" />{l('langEn')}</label
						>
						<label class="inline-flex min-h-11 items-center gap-2"
							><input type="radio" bind:group={noteLanguage} value="ta" />{l('langTa')}</label
						>
					</fieldset>
					{#if noteError}<p class="text-sm text-rose-700" role="alert">{noteError}</p>{/if}
					{#if noteSaved}<p class="text-sm text-emerald-700" role="status">{l('saved')}</p>{/if}
					<Button type="submit" disabled={savingNote} class="w-full">
						{savingNote ? l('saving') : l('saveNote')}
					</Button>
					{#if savedAt}<p class="text-xs text-[var(--sc-muted)]">
							{l('lastSaved')}: {savedAt}
						</p>{/if}
				</form>
			</Card>

			<Card class="space-y-3">
				<h2 class="font-bold">{l('pinnedTests')}</h2>
				<p class="text-sm text-[var(--sc-muted)]">{l('pinnedHelp')}</p>
				{#if data.tests.length}
					<form
						method="POST"
						action="?/pinTests"
						class="space-y-2"
						use:enhance={() => {
							savingPins = true;
							return async ({ update }) => {
								await update({ reset: false });
								savingPins = false;
							};
						}}
					>
						<ul class="divide-y divide-[var(--sc-border)]">
							{#each data.tests as option (option.test)}
								<li>
									<label class="flex min-h-11 items-center gap-3 text-sm">
										<input
											type="checkbox"
											name="test"
											value={option.test}
											checked={data.pinned.includes(option.test)}
											class="h-5 w-5 rounded"
										/>
										{option.label}
									</label>
								</li>
							{/each}
						</ul>
						{#if pinError}<p class="text-sm text-rose-700" role="alert">{pinError}</p>{/if}
						{#if pinsSaved}<p class="text-sm text-emerald-700" role="status">
								{l('pinsSaved')}
							</p>{/if}
						<Button type="submit" variant="secondary" disabled={savingPins} class="w-full">
							{savingPins ? l('saving') : l('savePins')}
						</Button>
					</form>
				{:else}
					<p class="text-sm text-[var(--sc-muted)]">{l('noTests')}</p>
				{/if}
			</Card>

			<Card class="space-y-3">
				<h2 id="pdf" class="scroll-mt-4 font-bold">{l('pdf')}</h2>
				<p class="text-sm text-[var(--sc-muted)]">{l('pdfHelp')}</p>
				<form bind:this={pdfForm} onsubmit={downloadPdf} class="space-y-3">
					<label class="block text-sm">
						<span class="font-semibold">{l('shareLink')}</span>
						<input
							type="url"
							name="link"
							inputmode="url"
							autocomplete="off"
							placeholder="https://…/s/…"
							class="mt-1 min-h-11 w-full rounded-lg border-slate-300 text-base"
						/>
					</label>
					<a
						href="/app/share"
						class="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--sc-primary)] underline"
						>{l('createShare')}</a
					>
					{#if pdfError}<p class="text-sm text-rose-700" role="alert">{pdfError}</p>{/if}
					<Button type="submit" disabled={pdfBusy} class="w-full">
						<Download size={16} />{pdfBusy ? l('generating') : l('downloadPdf')}
					</Button>
				</form>
			</Card>
		</aside>
	</div>
</div>
