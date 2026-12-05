<script lang="ts">
	import { BadgeCheck, CircleDashed, FileText } from '@lucide/svelte';
	import { t, type Lang } from '$lib/i18n';
	import { records } from '$lib/i18n/records';

	// Shared by the record views: every fact links to its source page and says whether a family
	// member checked it. Also imported by /app/labs, /app/conditions.
	type Source = {
		href: string;
		documentTitle: string;
		providerName: string | null;
		documentDate?: string | null;
		pageNo?: number;
		verified: boolean;
	};

	let { sources, lang }: { sources: Source[]; lang: Lang } = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- source hrefs are same-app paths built on the server. -->

{#if sources.length}
	<ul class="flex flex-col gap-1">
		{#each sources as source, index (index)}
			<li class="flex flex-wrap items-center gap-x-2 gap-y-1">
				<a
					href={source.href}
					class="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--sc-primary)] underline-offset-2 hover:underline"
				>
					<FileText size={16} aria-hidden="true" />
					<span
						>{source.providerName ?? source.documentTitle}{#if source.documentDate}, {source.documentDate}{/if}{#if source.pageNo},
							{t(records, 'page', lang)}
							{source.pageNo}{/if}</span
					>
				</a>
				{@render badge(source.verified)}
			</li>
		{/each}
	</ul>
{:else}
	<p class="text-xs text-[var(--sc-muted)]">{t(records, 'noSource', lang)}</p>
{/if}

{#snippet badge(verified: boolean)}
	{#if verified}
		<span
			class="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-xs font-semibold text-teal-800"
		>
			<BadgeCheck size={14} aria-hidden="true" />{t(records, 'verified', lang)}
		</span>
	{:else}
		<span
			class="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700"
		>
			<CircleDashed size={14} aria-hidden="true" />{t(records, 'auto', lang)}
		</span>
	{/if}
{/snippet}
