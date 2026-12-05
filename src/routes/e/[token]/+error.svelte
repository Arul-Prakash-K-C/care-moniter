<script lang="ts">
	import { page } from '$app/state';
	import { briefText } from '$lib/i18n/brief';
</script>

<svelte:head>
	<title>{briefText.eTitle.en} · CareThread</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<main class="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-2 p-6 text-center">
	{#if page.status === 429}
		<h1 class="text-xl font-bold text-[var(--sc-ink)]">{briefText.eTooMany.en}</h1>
		<p class="text-sm text-[var(--sc-muted)]" lang="ta">{briefText.eTooMany.ta}</p>
	{:else if page.status === 404}
		<h1 class="text-xl font-bold text-[var(--sc-ink)]">{briefText.eNotAvailable.en}</h1>
		<p class="text-sm text-[var(--sc-muted)]">{briefText.eNotAvailableHelp.en}</p>
		<p class="text-sm text-[var(--sc-muted)]" lang="ta">
			{briefText.eNotAvailable.ta}. {briefText.eNotAvailableHelp.ta}
		</p>
	{:else}
		<h1 class="text-xl font-bold text-[var(--sc-ink)]">Something went wrong</h1>
		<p class="text-sm text-[var(--sc-muted)]">Please try again in a moment.</p>
	{/if}
</main>
