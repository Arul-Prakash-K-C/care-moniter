<script lang="ts">
	import { Timer } from '@lucide/svelte';
	import type { SubmitFunction } from '@sveltejs/kit';
	import { enhance } from '$app/forms';
	import Button from '$lib/components/ui/button.svelte';
	import Card from '$lib/components/ui/card.svelte';
	import PageHeader from '$lib/components/ui/page-header.svelte';
	import { t } from '$lib/i18n';
	import { records } from '$lib/i18n/records';

	let { data } = $props();
	const r = (key: keyof typeof records) => t(records, key, data.lang);

	let pending = $state<'start' | 'stop' | 'cancel' | null>(null);
	let error = $state<string | null>(null);
	let now = $state(Date.now());

	$effect(() => {
		if (!data.running) return;
		const interval = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(interval);
	});

	function clock(seconds: number | null) {
		if (seconds === null) return '–';
		const minutes = Math.floor(seconds / 60);
		return `${minutes}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
	}
	const elapsed = $derived(
		data.running
			? Math.max(0, Math.floor((now - new Date(data.running.startedAt).getTime()) / 1000))
			: 0
	);
	const show = (value: number | null) => (value === null ? '–' : String(value));

	const submit =
		(action: 'start' | 'stop' | 'cancel'): SubmitFunction =>
		() => {
			pending = action;
			error = null;
			return async ({ result, update }) => {
				pending = null;
				if (result.type === 'failure')
					error =
						typeof result.data?.message === 'string' ? result.data.message : r('actionFailed');
				if (result.type === 'error') error = r('actionFailed');
				else {
					now = Date.now();
					await update();
				}
			};
		};
</script>

<svelte:head><title>{r('metricsTitle')} · CareThread</title></svelte:head>

<PageHeader title={r('metricsTitle')} />
<p class="mt-1 text-sm text-[var(--sc-muted)]">{r('metricsHelp')}</p>

<div class="mt-4 grid gap-4 lg:grid-cols-2 lg:items-start">
	<Card>
		{#if data.running}
			<p class="flex items-center gap-2 text-sm font-semibold text-teal-800">
				<Timer size={18} aria-hidden="true" />{r('running')}
			</p>
			<p class="mt-1 text-sm text-slate-700">
				{r(`task_${data.running.task}`)} · {r(`mode_${data.running.mode}`)}
			</p>
			<p class="mt-2 text-4xl font-bold text-[var(--sc-ink)] tabular-nums" aria-live="off">
				{clock(elapsed)}
			</p>

			<form
				method="POST"
				action="?/stop"
				use:enhance={submit('stop')}
				class="mt-4 flex flex-col gap-3"
			>
				<input type="hidden" name="metricId" value={data.running.id} />
				<div class="grid grid-cols-2 gap-3">
					<label class="flex flex-col gap-1 text-sm font-semibold text-slate-700">
						{r('factsFound')}
						<input
							name="factsFound"
							type="number"
							inputmode="numeric"
							min="0"
							max="50"
							required
							class="min-h-11 rounded-lg border-slate-300"
						/>
					</label>
					<label class="flex flex-col gap-1 text-sm font-semibold text-slate-700">
						{r('questionsAsked')}
						<input
							name="questionsAsked"
							type="number"
							inputmode="numeric"
							min="0"
							max="100"
							required
							class="min-h-11 rounded-lg border-slate-300"
						/>
					</label>
				</div>
				<fieldset>
					<legend class="text-sm font-semibold text-slate-700">{r('effort')}</legend>
					<div class="mt-1 grid grid-cols-5 gap-2">
						{#each [1, 2, 3, 4, 5] as rating (rating)}
							<label
								class="flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-slate-300 text-base font-semibold has-[:checked]:border-teal-700 has-[:checked]:bg-teal-50"
							>
								<input type="radio" name="effortRating" value={rating} required class="sr-only" />
								{rating}
							</label>
						{/each}
					</div>
				</fieldset>
				<label class="flex flex-col gap-1 text-sm font-semibold text-slate-700">
					{r('notes')}
					<textarea name="notes" maxlength="500" rows="2" class="rounded-lg border-slate-300"
					></textarea>
				</label>
				{#if error}<p class="text-sm text-rose-700" role="alert">{error}</p>{/if}
				<Button type="submit" disabled={pending !== null}>
					{pending === 'stop' ? r('saving') : r('stop')}
				</Button>
			</form>
			<form method="POST" action="?/cancel" use:enhance={submit('cancel')} class="mt-2">
				<input type="hidden" name="metricId" value={data.running.id} />
				<Button type="submit" variant="ghost" disabled={pending !== null} class="w-full">
					{pending === 'cancel' ? r('saving') : r('cancelTimer')}
				</Button>
			</form>
		{:else}
			<form
				method="POST"
				action="?/start"
				use:enhance={submit('start')}
				class="flex flex-col gap-3"
			>
				<fieldset>
					<legend class="text-sm font-semibold text-slate-700">{r('task')}</legend>
					{#each ['build_brief', 'find_five_facts'] as const as task (task)}
						<label class="mt-1 flex min-h-11 cursor-pointer items-start gap-2 py-2 text-sm">
							<input
								type="radio"
								name="task"
								value={task}
								required
								class="mt-0.5 h-5 w-5 text-teal-700"
							/>
							{r(`task_${task}`)}
						</label>
					{/each}
				</fieldset>
				<fieldset>
					<legend class="text-sm font-semibold text-slate-700">{r('mode')}</legend>
					<div class="mt-1 grid grid-cols-2 gap-2">
						{#each ['paper', 'app'] as const as mode (mode)}
							<label
								class="flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-slate-300 text-sm font-semibold has-[:checked]:border-teal-700 has-[:checked]:bg-teal-50"
							>
								<input type="radio" name="mode" value={mode} required class="sr-only" />
								{r(`mode_${mode}`)}
							</label>
						{/each}
					</div>
				</fieldset>
				{#if error}<p class="text-sm text-rose-700" role="alert">{error}</p>{/if}
				<Button type="submit" disabled={pending !== null}>
					{pending === 'start' ? r('starting') : r('start')}
				</Button>
			</form>
		{/if}
	</Card>

	<Card padded={false} class="overflow-x-auto p-4">
		<h2 class="text-lg font-bold text-[var(--sc-ink)]">{r('comparison')}</h2>
		<table class="mt-2 w-full min-w-[32rem] text-left text-sm">
			<thead class="text-xs text-[var(--sc-muted)]">
				<tr>
					<th class="py-2 pr-2">{r('task')}</th>
					<th class="py-2 pr-2">{r('mode')}</th>
					<th class="py-2 pr-2">{r('runs')}</th>
					<th class="py-2 pr-2">{r('avgTime')}</th>
					<th class="py-2 pr-2">{r('avgFacts')}</th>
					<th class="py-2 pr-2">{r('avgQuestions')}</th>
					<th class="py-2">{r('avgEffort')}</th>
				</tr>
			</thead>
			<tbody class="divide-y divide-slate-100">
				{#each data.summary as row (row.task + row.mode)}
					<tr>
						<td class="py-2 pr-2">{r(`task_${row.task}`).split(' (')[0]}</td>
						<td class="py-2 pr-2">{r(`mode_${row.mode}`)}</td>
						<td class="py-2 pr-2">{row.runs}</td>
						<td class="py-2 pr-2 tabular-nums">{clock(row.averageSeconds)}</td>
						<td class="py-2 pr-2">{show(row.averageFactsFound)}</td>
						<td class="py-2 pr-2">{show(row.averageQuestions)}</td>
						<td class="py-2">{show(row.averageEffort)}</td>
					</tr>
				{/each}
			</tbody>
		</table>

		<h2 class="mt-6 text-base font-bold text-[var(--sc-ink)]">{r('recentRuns')}</h2>
		{#if data.runs.length}
			<ul class="mt-2 divide-y divide-slate-100 text-sm">
				{#each data.runs as run (run.id)}
					<li class="flex flex-wrap justify-between gap-x-3 py-2">
						<span
							>{r(`task_${run.task}`).split(' (')[0]} · {r(`mode_${run.mode}`)} · {run.startedAt.slice(
								0,
								10
							)}</span
						>
						<span class="tabular-nums"
							>{clock(run.seconds)} · {r('factsFound')}: {show(run.factsFound)} · {r(
								'questionsAsked'
							)}: {show(run.questionsAsked)}</span
						>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="mt-2 text-sm text-[var(--sc-muted)]">{r('noRuns')}</p>
		{/if}
	</Card>
</div>
