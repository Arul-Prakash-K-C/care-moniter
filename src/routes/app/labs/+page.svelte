<script lang="ts">
	import Button from '$lib/components/ui/button.svelte';
	import Card from '$lib/components/ui/card.svelte';
	import PageHeader from '$lib/components/ui/page-header.svelte';
	import { t } from '$lib/i18n';
	import { common } from '$lib/i18n/common';
	import { records } from '$lib/i18n/records';
	import SourceList from '../medicines/source-list.svelte';

	let { data } = $props();
	const r = (key: keyof typeof records) => t(records, key, data.lang);
	type LabTest = (typeof data.tests)[number];

	const width = 160;
	const height = 40;
	/** A plain line through the printed values in date order; no reference bands, no colours for "good" or "bad". */
	function sparkline(points: LabTest['trend']['points']) {
		const values = points.map((point) => point.value);
		const min = Math.min(...values);
		const span = Math.max(...values) - min || 1;
		return points
			.map((point, index) => {
				const x = (index / (points.length - 1)) * (width - 8) + 4;
				const y = height - 4 - ((point.value - min) / span) * (height - 8);
				return `${x.toFixed(1)},${y.toFixed(1)}`;
			})
			.join(' ');
	}

	function trendText(test: LabTest) {
		const { trend } = test;
		const label = r(`trend_${trend.direction}`);
		if (trend.points.length < 2) return label;
		const first = trend.points[0];
		const last = trend.points[trend.points.length - 1];
		const unit = trend.unit ? ` ${trend.unit}` : '';
		return `${label}: ${r('trendFrom')} ${first.value}${unit} (${first.date}) ${r('trendTo')} ${last.value}${unit} (${last.date})`;
	}
</script>

<svelte:head><title>{r('labsTitle')} · CareThread</title></svelte:head>

<PageHeader title={r('labsTitle')} />
<p class="mt-1 text-sm text-[var(--sc-muted)]">{r('labsNotice')}</p>

{#if !data.tests.length}
	<Card class="mt-4 text-center">
		<p class="text-sm text-[var(--sc-muted)]">{r('noLabs')}</p>
		<Button href="/app/upload" class="mt-3">{r('uploadRecords')}</Button>
	</Card>
{:else}
	<ul class="mt-4 grid gap-4 lg:grid-cols-2">
		{#each data.tests as test (test.normalisedTest)}
			<li>
				<Card padded={false} class="p-4">
					<div class="flex items-start justify-between gap-3">
						<div class="min-w-0">
							<h2 class="text-base font-bold text-[var(--sc-ink)]">{test.testName}</h2>
							<p class="text-xs text-[var(--sc-muted)]">
								{test.results.length}
								{r('results')}
							</p>
						</div>
						{#if test.trend.points.length >= 2}
							<svg
								viewBox="0 0 {width} {height}"
								class="h-10 w-40 shrink-0"
								role="img"
								aria-label={trendText(test)}
							>
								<polyline
									points={sparkline(test.trend.points)}
									fill="none"
									stroke="var(--sc-primary)"
									stroke-width="2"
									stroke-linejoin="round"
									stroke-linecap="round"
								/>
							</svg>
						{/if}
					</div>
					<p class="mt-2 text-sm text-slate-700">{trendText(test)}</p>

					<ul class="mt-3 divide-y divide-slate-100">
						{#each [...test.results].reverse() as result (result.id)}
							<li class="py-2">
								<div class="flex flex-wrap items-baseline justify-between gap-x-3">
									<span class="text-sm text-[var(--sc-muted)]"
										>{result.sampleDate ?? r('undated')}</span
									>
									<span class="text-base font-bold text-[var(--sc-ink)]"
										>{result.value}{#if result.unit}
											{result.unit}{/if}</span
									>
								</div>
								{#if result.referenceRangeText || result.flagAsPrinted}
									<p class="text-xs text-slate-600">
										{#if result.referenceRangeText}{r('rangeAsPrinted')}: {result.referenceRangeText}{/if}
										{#if result.flagAsPrinted}
											· {r('flagAsPrinted')}: “{result.flagAsPrinted}”{/if}
									</p>
								{/if}
								<SourceList
									sources={result.source
										? [{ ...result.source, documentDate: null, verified: result.verified }]
										: []}
									lang={data.lang}
								/>
							</li>
						{/each}
					</ul>
				</Card>
			</li>
		{/each}
	</ul>
{/if}

<p class="mt-4 text-xs text-[var(--sc-muted)]">{t(common, 'noAdvice', data.lang)}</p>
