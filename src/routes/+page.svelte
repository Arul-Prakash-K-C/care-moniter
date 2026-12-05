<script lang="ts">
	import { FileText, QrCode, ShieldCheck } from '@lucide/svelte';
	import Button from '$lib/components/ui/button.svelte';

	let { data } = $props();
</script>

<svelte:head>
	<title>CareThread · your family's medical history, ready for the emergency room</title>
</svelte:head>

<main
	class="mx-auto flex min-h-dvh max-w-3xl flex-col gap-8 px-5 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]"
>
	<header class="flex items-center justify-between">
		<span class="text-lg font-extrabold text-[var(--sc-primary)]">CareThread</span>
		<Button href={data.signedIn ? '/app' : '/sign-in'} variant="secondary">
			{data.signedIn ? 'Open app' : 'Sign in'}
		</Button>
	</header>

	<section class="space-y-4">
		<h1
			class="text-3xl leading-tight font-extrabold tracking-tight text-[var(--sc-ink)] sm:text-5xl"
		>
			Your parent's records from every hospital, ready when the emergency room asks.
		</h1>
		<p class="text-base leading-relaxed text-[var(--sc-muted)]">
			Photograph discharge summaries, prescriptions and lab reports from different providers.
			CareThread turns them into a checked history where every line links to the page it came from,
			and hands the doctor a one-screen Emergency Visit Brief through a QR code and PIN.
		</p>
		<div class="flex flex-wrap gap-3">
			<Button href={data.signedIn ? '/app' : '/sign-in'} size="lg">
				{data.signedIn ? 'Open CareThread' : 'Sign in with your phone'}
			</Button>
		</div>
	</section>

	<ul class="grid gap-3 sm:grid-cols-3">
		<li class="rounded-xl border border-[var(--sc-border)] bg-white p-4">
			<FileText class="mb-2 text-[var(--sc-primary)]" aria-hidden="true" />
			<strong class="block">Scan once</strong>
			<span class="text-sm text-[var(--sc-muted)]"
				>Paper and digital records from several providers in one place.</span
			>
		</li>
		<li class="rounded-xl border border-[var(--sc-border)] bg-white p-4">
			<ShieldCheck class="mb-2 text-[var(--sc-primary)]" aria-hidden="true" />
			<strong class="block">Checked by family</strong>
			<span class="text-sm text-[var(--sc-muted)]"
				>Each fact shows whether a family member confirmed it, and its source page.</span
			>
		</li>
		<li class="rounded-xl border border-[var(--sc-border)] bg-white p-4">
			<QrCode class="mb-2 text-[var(--sc-primary)]" aria-hidden="true" />
			<strong class="block">Share safely</strong>
			<span class="text-sm text-[var(--sc-muted)]"
				>A link with a PIN that expires, can be revoked, and logs every view.</span
			>
		</li>
	</ul>

	<footer
		class="mt-auto space-y-1 border-t border-[var(--sc-border)] pt-4 text-xs text-[var(--sc-muted)]"
	>
		<p>Demo build: all patient data shown is synthetic.</p>
		<p>CareThread shows what your records say. It does not give medical advice.</p>
	</footer>
</main>
