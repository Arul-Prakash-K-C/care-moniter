<script lang="ts">
	import { Check, ExternalLink, Pencil, X } from '@lucide/svelte';
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';
	import Button from '$lib/components/ui/button.svelte';
	import Card from '$lib/components/ui/card.svelte';
	import PageHeader from '$lib/components/ui/page-header.svelte';
	import { t } from '$lib/i18n';
	import {
		dateFieldKeys,
		factKindLabels,
		factText,
		fieldLabels,
		kindFields,
		pipeline
	} from '$lib/i18n/pipeline';
	import type { FactKind } from '$lib/types/care';

	type EditableKind = Exclude<FactKind, 'unreadable'>;

	let { data, form } = $props();
	const tr = (key: keyof typeof pipeline) => t(pipeline, key, data.lang);
	const editableKinds = Object.keys(kindFields) as EditableKind[];

	let editing = $state<string | null>(null);
	let correctionKind = $state<EditableKind>('medication');
	let pending = $state<string | null>(null);

	function startEdit(id: string, kind: FactKind) {
		editing = id;
		correctionKind = kind === 'unreadable' ? 'medication' : kind;
	}

	const submit =
		(id: string): SubmitFunction =>
		() => {
			pending = id;
			return async ({ result, update }) => {
				await update();
				pending = null;
				if (result.type === 'success') editing = null;
			};
		};

	const fieldValue = (value: Record<string, unknown>, key: string) =>
		typeof value[key] === 'string' ? (value[key] as string) : '';
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- every href here is a same-app path built in code. -->

<svelte:head><title>{tr('reviewTitle')} · CareThread</title></svelte:head>

<PageHeader title={tr('reviewTitle')} />
<p class="mt-2 text-sm text-[var(--sc-muted)]">
	{data.canVerify ? tr('reviewIntro') : tr('reviewReadOnly')}
</p>

{#if data.items.length === 0}
	<Card class="mt-4"><p class="text-sm text-[var(--sc-muted)]">{tr('reviewEmpty')}</p></Card>
{:else}
	<ul class="mt-4 flex flex-col gap-3">
		{#each data.items as item (item.id)}
			<li>
				<Card class="grid gap-4 lg:grid-cols-[14rem_1fr]">
					<div>
						{#if item.pageId && item.pageMimeType !== 'application/pdf'}
							<a href="/api/files/{item.pageId}" target="_blank" rel="noopener">
								<img
									src="/api/files/{item.pageId}"
									alt="{tr('pageImageAlt')} {item.pageNo}"
									class="max-h-72 w-full rounded border border-[var(--sc-border)] bg-slate-50 object-contain"
									loading="lazy"
								/>
							</a>
						{:else if item.pageId}
							<Button
								href="/api/files/{item.pageId}#page={item.pageNo}"
								variant="secondary"
								target="_blank"
								rel="noopener"
								class="w-full"
							>
								<ExternalLink size={16} aria-hidden="true" />{tr('openSource')}
							</Button>
						{/if}
						<a
							href="/app/documents/{item.documentId}"
							class="mt-1 block min-h-11 py-2 text-xs font-semibold text-[var(--sc-primary)] hover:underline"
							>{item.documentTitle} · {tr('page')} {item.pageNo}</a
						>
					</div>

					<div class="min-w-0">
						<p class="text-xs font-bold text-[var(--sc-muted)] uppercase">
							{t(factKindLabels, item.kind, data.lang)} · {tr('fromRecord')}
						</p>
						<p
							class="mt-1 text-base font-semibold {item.kind === 'unreadable' ||
							item.kind === 'allergy'
								? 'text-[var(--ct-alert)]'
								: 'text-[var(--sc-ink)]'}"
						>
							{factText(item.kind, item.value, data.lang)}
						</p>
						{#if item.sourceQuote}
							<p class="mt-2 text-sm text-slate-700">
								<span class="font-semibold">{tr('sourceQuote')}:</span>
								<q class="italic">{item.sourceQuote}</q>
							</p>
						{/if}
						<p class="mt-1 text-xs text-[var(--sc-muted)]">
							{tr('confidence')}: {Math.round(item.confidence * 100)}%
						</p>

						{#if form?.factId === item.id && form?.message}
							<p class="mt-2 rounded-lg bg-rose-50 p-2 text-sm text-rose-800" role="alert">
								{form.message}
							</p>
						{/if}

						{#if data.canVerify}
							{#if editing === item.id}
								<form
									method="POST"
									action="?/correct"
									class="mt-3 grid gap-3 sm:grid-cols-2"
									use:enhance={submit(item.id)}
								>
									<input type="hidden" name="factId" value={item.id} />
									{#if item.kind === 'unreadable'}
										<label class="text-xs font-semibold text-slate-600 sm:col-span-2">
											{tr('chooseKind')}
											<select
												name="kind"
												bind:value={correctionKind}
												class="mt-1 block min-h-11 w-full rounded-lg border-slate-300 text-base"
											>
												{#each editableKinds as kind (kind)}
													<option value={kind}>{t(factKindLabels, kind, data.lang)}</option>
												{/each}
											</select>
										</label>
									{/if}
									{#each kindFields[correctionKind] as key (key)}
										<label class="text-xs font-semibold text-slate-600">
											{t(fieldLabels, key, data.lang)}
											<input
												name="value.{key}"
												type={dateFieldKeys.has(key) ? 'date' : 'text'}
												value={fieldValue(item.value, key)}
												maxlength="500"
												class="mt-1 block min-h-11 w-full rounded-lg border-slate-300 text-base"
											/>
										</label>
									{/each}
									<div class="flex gap-2 sm:col-span-2">
										<Button type="submit" disabled={pending === item.id}>
											{pending === item.id ? tr('saving') : tr('saveCorrection')}
										</Button>
										<Button variant="ghost" onclick={() => (editing = null)}>{tr('cancel')}</Button>
									</div>
								</form>
							{:else}
								<div class="mt-3 flex flex-wrap gap-2">
									<form method="POST" action="?/verify" use:enhance={submit(item.id)}>
										<input type="hidden" name="factId" value={item.id} />
										<Button type="submit" disabled={pending === item.id}>
											<Check size={16} aria-hidden="true" />{pending === item.id
												? tr('saving')
												: tr('confirm')}
										</Button>
									</form>
									<Button
										variant="secondary"
										disabled={pending === item.id}
										onclick={() => startEdit(item.id, item.kind)}
									>
										<Pencil size={16} aria-hidden="true" />{tr('correct')}
									</Button>
									<form method="POST" action="?/reject" use:enhance={submit(item.id)}>
										<input type="hidden" name="factId" value={item.id} />
										<Button type="submit" variant="ghost" disabled={pending === item.id}>
											<X size={16} aria-hidden="true" />{tr('reject')}
										</Button>
									</form>
								</div>
							{/if}
						{/if}
					</div>
				</Card>
			</li>
		{/each}
	</ul>
{/if}
