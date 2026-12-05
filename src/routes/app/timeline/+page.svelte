<script lang="ts">
	import { CircleAlert, FileText, Hospital } from '@lucide/svelte';
	import Button from '$lib/components/ui/button.svelte';
	import Card from '$lib/components/ui/card.svelte';
	import PageHeader from '$lib/components/ui/page-header.svelte';
	import Tabs from '$lib/components/ui/tabs.svelte';
	import { t } from '$lib/i18n';
	import { records } from '$lib/i18n/records';

	let { data } = $props();
	const r = (key: keyof typeof records) => t(records, key, data.lang);
	type Item = (typeof data.items)[number];

	let view = $state('date');
	const tabs = $derived([
		{ key: 'date', label: r('byDate') },
		{ key: 'provider', label: r('byProvider') }
	]);
	const groups = $derived(
		view === 'date'
			? [{ key: 'all', title: null, items: data.items }]
			: data.byProvider.map((group) => ({
					key: group.provider?.id ?? 'none',
					title: group.provider?.name ?? r('noProvider'),
					items: group.items
				}))
	);
	const dateText = (item: Item) =>
		item.date
			? item.type === 'encounter' && item.endDate && item.endDate !== item.date
				? `${item.date} – ${item.endDate}`
				: item.date
			: r('undated');
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- every href here is a same-app path built on the server. -->

<svelte:head><title>{r('timelineTitle')} · CareThread</title></svelte:head>

<PageHeader title={r('timelineTitle')} />

{#if !data.items.length}
	<Card class="mt-4 text-center">
		<p class="text-sm text-[var(--sc-muted)]">{r('emptyRecords')}</p>
		<Button href="/app/upload" class="mt-3">{r('uploadRecords')}</Button>
	</Card>
{:else}
	<Tabs {tabs} bind:value={view} ariaLabel={r('timelineTitle')} class="mt-4" />
	{#each groups as group (group.key)}
		<section class="mt-4">
			{#if group.title}
				<h2 class="mb-2 flex items-center gap-2 text-base font-bold text-[var(--sc-ink)]">
					<Hospital size={18} aria-hidden="true" />{group.title}
				</h2>
			{/if}
			<ol class="flex flex-col gap-3 border-l-2 border-[var(--sc-border)] pl-4">
				{#each group.items as item (item.type + item.id)}
					<li>
						<Card padded={false} class="p-4">
							<p class="text-xs font-semibold text-[var(--sc-muted)]">
								<time>{dateText(item)}</time>
								{#if view === 'date'}· {item.provider?.name ?? r('noProvider')}{/if}
							</p>
							{#if item.type === 'encounter'}
								<h3 class="mt-1 text-sm font-bold text-[var(--sc-ink)]">{r(item.kind)}</h3>
								<ul class="mt-1">
									{#each item.documents as doc (doc.id)}
										<li>
											<a
												href={doc.href}
												class="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--sc-primary)] hover:underline"
											>
												<FileText size={16} aria-hidden="true" />{doc.title}
												{#if doc.date}<span class="font-normal text-[var(--sc-muted)]"
														>{doc.date}</span
													>{/if}
											</a>
										</li>
									{/each}
								</ul>
								{#each item.gaps as gap (gap)}
									<p class="mt-1 flex items-center gap-1.5 text-sm text-[var(--ct-alert)]">
										<CircleAlert size={16} aria-hidden="true" />{r(`gap_${gap}`)}
									</p>
								{/each}
							{:else}
								<a
									href={item.href}
									class="mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--sc-primary)] hover:underline"
								>
									<FileText size={16} aria-hidden="true" />{item.title}
								</a>
								{#if item.status !== 'ready'}
									<span class="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700"
										>{r(`status_${item.status}` as keyof typeof records)}</span
									>
								{/if}
							{/if}
						</Card>
					</li>
				{/each}
			</ol>
		</section>
	{/each}
{/if}
