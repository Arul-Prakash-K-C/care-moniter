<script lang="ts">
	import { Camera, FileUp, RotateCw, Trash2, FileText, Link2 } from '@lucide/svelte';
	import { enhance } from '$app/forms';
	import Button from '$lib/components/ui/button.svelte';
	import Card from '$lib/components/ui/card.svelte';
	import PageHeader from '$lib/components/ui/page-header.svelte';
	import { t } from '$lib/i18n';
	import { pipeline } from '$lib/i18n/pipeline';

	let { data, form } = $props();
	const tr = (key: keyof typeof pipeline) => t(pipeline, key, data.lang);

	type Item = {
		id: number;
		original: File;
		file: File | null;
		rotation: number;
		preview: string | null;
		isPdf: boolean;
		error: boolean;
	};

	let items = $state<Item[]>([]);
	let enhanceOn = $state(true);
	let usedCamera = $state(false);
	let preparing = $state(0);
	let submitting = $state(false);
	let importing = $state(false);
	let clientError = $state('');
	let nextId = 0;

	const ready = $derived(items.filter((item) => item.file && !item.error));
	const pageCount = $derived(ready.length);

	/** EXIF rotation (from-image), optional quarter turns, then grayscale and a contrast boost. */
	async function prepare(file: File, rotation: number, boost: boolean) {
		const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
		const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
		const width = Math.round(bitmap.width * scale);
		const height = Math.round(bitmap.height * scale);
		const sideways = rotation % 180 !== 0;
		const canvas = document.createElement('canvas');
		canvas.width = sideways ? height : width;
		canvas.height = sideways ? width : height;
		const context = canvas.getContext('2d');
		if (!context) throw new Error('canvas');
		context.translate(canvas.width / 2, canvas.height / 2);
		context.rotate((rotation * Math.PI) / 180);
		context.drawImage(bitmap, -width / 2, -height / 2, width, height);
		bitmap.close();
		if (boost) {
			const image = context.getImageData(0, 0, canvas.width, canvas.height);
			const pixels = image.data;
			for (let index = 0; index < pixels.length; index += 4) {
				const gray = 0.299 * pixels[index] + 0.587 * pixels[index + 1] + 0.114 * pixels[index + 2];
				const value = Math.max(0, Math.min(255, (gray - 128) * 1.4 + 128));
				pixels[index] = pixels[index + 1] = pixels[index + 2] = value;
			}
			context.putImageData(image, 0, 0);
		}
		const blob = await new Promise<Blob | null>((resolve) =>
			canvas.toBlob(resolve, 'image/jpeg', 0.85)
		);
		if (!blob) throw new Error('encode');
		const base = file.name.replace(/\.[^.]+$/, '') || 'page';
		return new File([blob], `${base}.jpg`, { type: 'image/jpeg' });
	}

	async function render(item: Item) {
		preparing += 1;
		try {
			const file = await prepare(item.original, item.rotation, enhanceOn);
			if (item.preview) URL.revokeObjectURL(item.preview);
			item.file = file;
			item.preview = URL.createObjectURL(file);
			item.error = false;
		} catch {
			item.error = true;
			item.file = null;
		} finally {
			preparing -= 1;
		}
	}

	async function add(event: Event, fromCamera: boolean) {
		const input = event.currentTarget as HTMLInputElement;
		const files = [...(input.files ?? [])];
		input.value = '';
		clientError = '';
		if (!files.length) return;
		const hasPdf = files.some((file) => file.type === 'application/pdf');
		if (hasPdf && (files.length > 1 || items.length > 0)) {
			clientError = tr('pdfOnlyOne');
			return;
		}
		if (items.some((item) => item.isPdf)) {
			clientError = tr('pdfOnlyOne');
			return;
		}
		if (fromCamera) usedCamera = true;
		for (const file of files) {
			const isPdf = file.type === 'application/pdf';
			items.push({
				id: nextId++,
				original: file,
				file: isPdf ? file : null,
				rotation: 0,
				preview: null,
				isPdf,
				error: false
			});
			if (!isPdf) await render(items[items.length - 1]);
		}
	}

	function rotate(item: Item) {
		item.rotation = (item.rotation + 90) % 360;
		void render(item);
	}

	function removeItem(item: Item) {
		if (item.preview) URL.revokeObjectURL(item.preview);
		items = items.filter((candidate) => candidate.id !== item.id);
	}

	function toggleEnhance() {
		for (const item of items) if (!item.isPdf) void render(item);
	}
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- every href here is a same-app path built in code. -->

<svelte:head><title>{tr('uploadTitle')} · CareThread</title></svelte:head>

<PageHeader title={tr('uploadTitle')} />
<p class="mt-2 text-sm text-[var(--sc-muted)]">{tr('uploadIntro')}</p>

{#if data.demoFallback}
	<p class="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
		{tr('demoFallback')}
	</p>
{/if}

<div class="mt-4 grid gap-4 lg:grid-cols-[1fr_20rem]">
	<Card>
		<form
			method="POST"
			action="?/upload"
			enctype="multipart/form-data"
			use:enhance={({ formData, cancel }) => {
				if (!ready.length) {
					clientError = tr('noPages');
					cancel();
					return;
				}
				formData.delete('pages');
				for (const item of ready) if (item.file) formData.append('pages', item.file);
				formData.set('source', usedCamera ? 'camera_scan' : 'caregiver_upload');
				submitting = true;
				clientError = '';
				return async ({ update }) => {
					await update();
					submitting = false;
				};
			}}
		>
			<div class="grid gap-3 sm:grid-cols-2">
				<label
					class="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 text-base font-semibold text-white focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-teal-700 hover:bg-teal-800"
				>
					<Camera size={22} aria-hidden="true" />
					{tr('scanCamera')}
					<input
						type="file"
						accept="image/*"
						capture="environment"
						multiple
						class="sr-only"
						disabled={submitting}
						onchange={(event) => add(event, true)}
					/>
				</label>
				<label
					class="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-base font-semibold text-slate-700 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-teal-700 hover:bg-slate-50"
				>
					<FileUp size={22} aria-hidden="true" />
					{tr('chooseFiles')}
					<input
						type="file"
						accept="image/*,application/pdf"
						multiple
						class="sr-only"
						disabled={submitting}
						onchange={(event) => add(event, false)}
					/>
				</label>
			</div>

			<label class="mt-4 flex min-h-11 items-center gap-3 text-sm text-slate-700">
				<input
					type="checkbox"
					class="h-5 w-5 rounded border-slate-300 text-teal-700"
					bind:checked={enhanceOn}
					onchange={toggleEnhance}
					disabled={submitting}
				/>
				{tr('enhance')}
			</label>

			<h2 class="mt-4 text-sm font-bold text-[var(--sc-ink)]">
				{tr('pages')} ({pageCount})
			</h2>
			{#if preparing > 0}
				<p class="mt-2 text-sm text-[var(--sc-muted)]" role="status">{tr('preparing')}</p>
			{/if}
			{#if items.length === 0}
				<p class="mt-2 text-sm text-[var(--sc-muted)]">{tr('noPages')}</p>
			{:else}
				<ol class="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
					{#each items as item, index (item.id)}
						<li class="rounded-lg border border-[var(--sc-border)] p-2">
							<div
								class="flex aspect-[3/4] items-center justify-center overflow-hidden rounded bg-slate-50"
							>
								{#if item.isPdf}
									<FileText size={36} class="text-slate-400" aria-hidden="true" />
								{:else if item.error}
									<p class="p-2 text-center text-xs text-rose-700" role="alert">
										{tr('photoFailed')}
									</p>
								{:else if item.preview}
									<img
										src={item.preview}
										alt="{tr('page')} {index + 1}"
										class="h-full w-full object-contain"
									/>
								{/if}
							</div>
							<p class="mt-1 truncate text-xs text-slate-600">
								{tr('page')}
								{index + 1}{item.isPdf ? ' · PDF' : ''}
							</p>
							<div class="mt-1 flex gap-1">
								{#if !item.isPdf}
									<button
										type="button"
										class="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
										aria-label="{tr('rotate')} {tr('page')} {index + 1}"
										disabled={submitting}
										onclick={() => rotate(item)}><RotateCw size={18} /></button
									>
								{/if}
								<button
									type="button"
									class="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg text-rose-700 hover:bg-rose-50"
									aria-label="{tr('remove')} {tr('page')} {index + 1}"
									disabled={submitting}
									onclick={() => removeItem(item)}><Trash2 size={18} /></button
								>
							</div>
						</li>
					{/each}
				</ol>
			{/if}

			<label class="mt-4 block text-sm font-semibold text-slate-700" for="upload-title"
				>{tr('titleLabel')}</label
			>
			<input
				id="upload-title"
				name="title"
				maxlength="120"
				class="mt-1 block min-h-11 w-full rounded-lg border-slate-300 text-base"
				aria-describedby="upload-title-hint"
				disabled={submitting}
			/>
			<p id="upload-title-hint" class="mt-1 text-xs text-[var(--sc-muted)]">{tr('titleHint')}</p>

			{#if clientError || form?.message}
				<p class="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-800" role="alert">
					{clientError || form?.message}
				</p>
			{/if}

			<Button
				type="submit"
				size="lg"
				class="mt-4 w-full"
				disabled={submitting || preparing > 0 || pageCount === 0}
			>
				{submitting
					? `${tr('uploading')} ${pageCount} ${tr('pages').toLowerCase()}…`
					: tr('uploadButton')}
			</Button>
		</form>
	</Card>

	<Card>
		<h2 class="flex items-center gap-2 text-base font-bold text-[var(--sc-ink)]">
			<Link2 size={18} aria-hidden="true" />{tr('abdmTitle')}
			<span class="rounded bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900"
				>{tr('simulated')}</span
			>
		</h2>
		<p class="mt-2 text-sm text-[var(--sc-muted)]">{tr('abdmIntro')}</p>
		<form
			method="POST"
			action="?/abdm"
			use:enhance={() => {
				importing = true;
				return async ({ update }) => {
					await update();
					importing = false;
				};
			}}
		>
			<Button
				type="submit"
				variant="secondary"
				class="mt-3 w-full"
				disabled={importing || !data.abdmAvailable}
			>
				{importing ? tr('abdmLoading') : tr('abdmButton')}
			</Button>
		</form>
		{#if !data.abdmAvailable || form?.abdmMessage === 'unavailable'}
			<p class="mt-2 text-xs text-[var(--sc-muted)]">{tr('abdmUnavailable')}</p>
		{/if}
		{#if form?.abdm}
			<p class="mt-2 text-sm text-teal-800" role="status">
				{tr('abdmDone')}: {form.abdm.imported}.
				<a href="/app/documents" class="font-semibold underline">{tr('documentsTitle')}</a>
			</p>
		{/if}
	</Card>
</div>
