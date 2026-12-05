<script lang="ts">
	import './layout.css';
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import { common } from '$lib/i18n/common';

	let { data, children } = $props();
	// A page's own language (for example /s?lang=ta) wins over the cookie.
	const lang = $derived((page.data.lang ?? data.lang) as Lang);
</script>

<svelte:head>
	<title>CareThread</title>
	<link rel="preconnect" href="https://fonts.googleapis.com" />
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
	<link
		rel="stylesheet"
		href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap"
	/>
</svelte:head>

{#if data.demo}
	<!-- In the page flow (not fixed), so it never covers content on small screens. -->
	<p
		role="note"
		{lang}
		data-testid="demo-banner"
		class="border-b border-amber-300 bg-amber-100 px-4 pt-[max(0.375rem,env(safe-area-inset-top))] pb-1.5 text-center text-xs leading-snug font-semibold text-amber-950"
	>
		{t(common, 'demoBanner', lang)}
	</p>
{/if}

{@render children()}
