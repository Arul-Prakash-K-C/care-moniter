<script lang="ts">
	// Records a short voice note in the browser and asks the server to transcribe it (Sarvam).
	// Adapted from SymphoCare's ambient-listening panel. The audio is sent once and never stored.
	import { Mic, Square, X } from '@lucide/svelte';
	import { onDestroy } from 'svelte';
	import { t, type Lang } from '$lib/i18n';
	import { briefText } from '$lib/i18n/brief';

	let {
		lang,
		configured,
		onTranscript
	}: {
		lang: Lang;
		/** False when the server has no Sarvam key: the button is replaced by a hint to type. */
		configured: boolean;
		onTranscript: (text: string) => void;
	} = $props();

	const MAX_SECONDS = 180;
	const l = (key: keyof typeof briefText) => t(briefText, key, lang);

	let phase = $state<'idle' | 'recording' | 'transcribing' | 'done'>('idle');
	let errorMessage = $state('');
	let elapsed = $state(0);
	let language = $state<'auto' | 'ta' | 'en'>('auto');
	let recorder: MediaRecorder | null = null;
	let stream: MediaStream | null = null;
	let chunks: Blob[] = [];
	let discarding = false;
	let timer: ReturnType<typeof setInterval> | null = null;

	const clock = (seconds: number) =>
		`${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

	function pickMimeType() {
		const candidates = [
			'audio/webm;codecs=opus',
			'audio/ogg;codecs=opus',
			'audio/mp4',
			'audio/webm'
		];
		return candidates.find((type) => MediaRecorder.isTypeSupported?.(type)) ?? '';
	}

	function release() {
		if (timer) clearInterval(timer);
		timer = null;
		stream?.getTracks().forEach((track) => track.stop());
		stream = null;
	}

	async function start() {
		errorMessage = '';
		try {
			if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported');
			stream = await navigator.mediaDevices.getUserMedia({
				audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }
			});
		} catch {
			errorMessage = l('micBlocked');
			return;
		}
		const mimeType = pickMimeType();
		recorder = new MediaRecorder(stream, {
			...(mimeType ? { mimeType } : {}),
			audioBitsPerSecond: 32_000
		});
		chunks = [];
		discarding = false;
		recorder.ondataavailable = (event) => {
			if (event.data.size) chunks.push(event.data);
		};
		recorder.onstop = () => {
			release();
			const blob = new Blob(chunks, { type: recorder?.mimeType || mimeType || 'audio/webm' });
			chunks = [];
			if (discarding) {
				phase = 'idle';
				return;
			}
			void transcribe(blob);
		};
		recorder.start(1000);
		elapsed = 0;
		const started = Date.now();
		timer = setInterval(() => {
			elapsed = (Date.now() - started) / 1000;
			if (elapsed >= MAX_SECONDS) stop();
		}, 250);
		phase = 'recording';
	}

	function stop() {
		if (recorder && recorder.state !== 'inactive') recorder.stop();
	}

	function cancel() {
		discarding = true;
		stop();
	}

	async function transcribe(blob: Blob) {
		phase = 'transcribing';
		const body = new FormData();
		body.append('audio', blob, 'note');
		body.append('language', language);
		try {
			const response = await fetch('/app/brief/transcribe', { method: 'POST', body });
			const payload = (await response.json().catch(() => null)) as {
				transcript?: string;
				message?: string;
			} | null;
			if (!response.ok || typeof payload?.transcript !== 'string') {
				errorMessage = payload?.message ?? l('failed');
				phase = 'idle';
				return;
			}
			onTranscript(payload.transcript);
			phase = 'done';
		} catch {
			errorMessage = l('failed');
			phase = 'idle';
		}
	}

	onDestroy(() => {
		discarding = true;
		if (recorder && recorder.state !== 'inactive') recorder.stop();
		release();
	});
</script>

{#if !configured}
	<p class="rounded-lg bg-slate-50 px-3 py-2 text-sm text-[var(--sc-muted)]">{l('noStt')}</p>
{:else}
	<div class="space-y-2">
		{#if phase === 'recording'}
			<div class="flex flex-wrap items-center gap-2" role="status" aria-live="polite">
				<span class="inline-flex items-center gap-2 text-sm font-semibold text-[var(--ct-alert)]">
					<span
						class="h-2.5 w-2.5 animate-pulse rounded-full bg-[var(--ct-alert)]"
						aria-hidden="true"
					></span>
					{l('recording')}
					{clock(elapsed)} / {clock(MAX_SECONDS)}
				</span>
				<button
					type="button"
					onclick={stop}
					class="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--ct-alert)] px-4 text-sm font-semibold text-white"
					><Square size={16} />{l('stop')}</button
				>
				<button
					type="button"
					onclick={cancel}
					class="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-slate-600 hover:bg-slate-100"
					><X size={16} />{l('cancel')}</button
				>
			</div>
		{:else}
			<div class="flex flex-wrap items-end gap-2">
				<label class="text-sm">
					<span class="block text-xs font-semibold text-[var(--sc-muted)]"
						>{l('speechLanguage')}</span
					>
					<select
						bind:value={language}
						disabled={phase === 'transcribing'}
						class="min-h-11 rounded-lg border-slate-300 text-sm"
					>
						<option value="auto">{l('langAuto')}</option>
						<option value="ta">{l('langTa')}</option>
						<option value="en">{l('langEn')}</option>
					</select>
				</label>
				<button
					type="button"
					onclick={start}
					disabled={phase === 'transcribing'}
					class="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-xs hover:bg-slate-50 disabled:opacity-50"
					><Mic size={16} />{l('record')}</button
				>
			</div>
			{#if phase === 'transcribing'}
				<p class="text-sm text-[var(--sc-muted)]" role="status" aria-live="polite">
					{l('transcribing')}
				</p>
			{:else if phase === 'done'}
				<p class="text-sm text-emerald-700" role="status" aria-live="polite">{l('transcribed')}</p>
			{/if}
		{/if}
		{#if errorMessage}
			<p class="text-sm text-rose-700" role="alert">{errorMessage}</p>
		{/if}
	</div>
{/if}
