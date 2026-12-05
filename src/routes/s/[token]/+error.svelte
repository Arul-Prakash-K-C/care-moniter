<script lang="ts">
	import { page } from '$app/state';
	import { t } from '$lib/i18n';
	import { clinician } from '$lib/i18n/share';

	const lang = $derived(page.url.searchParams.get('lang') === 'ta' ? 'ta' : 'en');
	const gone = $derived(page.status === 410);
	const missing = $derived(page.status === 404);
	const title = $derived(
		gone
			? t(clinician, 'goneTitle', lang)
			: missing
				? t(clinician, 'missingTitle', lang)
				: t(clinician, 'actionFailed', lang)
	);
</script>

<svelte:head>
	<title>{title} · CareThread</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<main class="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-3 px-5 text-center">
	<span class="text-sm font-extrabold text-[var(--sc-primary)]">CareThread</span>
	<h1 class="text-xl font-bold">{title}</h1>
	{#if gone}
		<p class="text-sm text-[var(--sc-muted)]">{t(clinician, 'goneText', lang)}</p>
	{:else if missing}
		<p class="text-sm text-[var(--sc-muted)]">{t(clinician, 'missingText', lang)}</p>
	{:else if page.error?.message}
		<p class="text-sm text-[var(--sc-muted)]">{page.error.message}</p>
	{/if}
</main>
