<script lang="ts">
	import { Phone } from '@lucide/svelte';
	import { t } from '$lib/i18n';
	import { briefText } from '$lib/i18n/brief';
	import type { BriefLine } from '$lib/types/care';

	type CardLine = Pick<BriefLine, 'text' | 'verification'>;

	let { data } = $props();
	const card = $derived(data.card);
	const l = (key: keyof typeof briefText) => t(briefText, key, data.lang);
	const labels = {
		verified: { en: 'Family-verified', ta: 'குடும்பம் சரிபார்த்தது' },
		auto: { en: 'From record, not yet checked', ta: 'பதிவிலிருந்து, இன்னும் சரிபார்க்கவில்லை' },
		none: { en: 'None recorded', ta: 'எதுவும் பதிவு இல்லை' },
		noKnown: {
			en: 'No known allergies (confirmed by family)',
			ta: 'அறியப்பட்ட ஒவ்வாமை இல்லை (குடும்பம் உறுதிப்படுத்தியது)'
		}
	};
	const lb = (key: keyof typeof labels) => t(labels, key, data.lang);
	const asOf = $derived(
		new Date(card.generatedAt).toLocaleString(data.lang === 'ta' ? 'ta-IN' : 'en-IN', {
			dateStyle: 'medium',
			timeStyle: 'short',
			timeZone: 'Asia/Kolkata'
		})
	);
	const sections = $derived(
		[
			{ key: 'f_bloodThinning', lines: card.bloodThinning, alert: true },
			{ key: 'f_conditions', lines: card.conditions, alert: false },
			{ key: 'f_otherMedicines', lines: card.otherMedicines, alert: false }
		].filter((s) => s.lines !== undefined) as {
			key: keyof typeof briefText;
			lines: CardLine[];
			alert: boolean;
		}[]
	);
</script>

<svelte:head>
	<title>{l('eTitle')} · CareThread</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

{#snippet lines(items: CardLine[])}
	{#if items.length}
		<ul class="divide-y divide-[var(--sc-border)]">
			{#each items as item, i (i)}
				<li class="py-2">
					<span>{item.text}</span>
					<span
						class="ml-1 inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold {item.verification ===
						'verified'
							? 'border-emerald-200 bg-emerald-50 text-emerald-700'
							: 'border-amber-200 bg-amber-50 text-amber-800'}">{lb(item.verification)}</span
					>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="py-2 text-sm text-[var(--sc-muted)]">{lb('none')}</p>
	{/if}
{/snippet}

<main
	class="mx-auto min-h-screen w-full max-w-xl space-y-3 bg-[#f6f8f7] p-4 text-[15px] text-[var(--sc-ink)]"
>
	<header class="rounded-xl bg-[var(--ct-alert)] p-4 text-white">
		<p class="text-xs font-bold tracking-wider uppercase">{l('eTitle')}</p>
		{#if card.name}<h1 class="mt-1 text-2xl font-bold break-words">{card.name}</h1>{/if}
		<dl class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
			{#if card.age !== undefined && card.age !== null}
				<div>
					<dt class="inline opacity-80">{l('f_age')}:</dt>
					<dd class="inline font-semibold">{card.age}</dd>
				</div>
			{/if}
			{#if card.bloodGroup !== undefined}
				<div>
					<dt class="inline opacity-80">{l('f_bloodGroup')}:</dt>
					<dd class="inline font-semibold">{card.bloodGroup ?? '—'}</dd>
				</div>
			{/if}
			{#if card.preferredLanguage}
				<div>
					<dt class="inline opacity-80">{l('f_preferredLanguage')}:</dt>
					<dd class="inline font-semibold">{card.preferredLanguage}</dd>
				</div>
			{/if}
		</dl>
	</header>

	{#if card.allergies}
		<section
			class="rounded-xl border border-[var(--sc-border)] bg-white p-4"
			aria-labelledby="e-allergies"
		>
			<h2 id="e-allergies" class="font-bold text-[var(--ct-alert)]">{l('f_allergies')}</h2>
			{#if card.allergies.lines.length}
				{@render lines(card.allergies.lines)}
			{:else}
				<p class="py-2 text-sm">
					{card.allergies.status === 'none_confirmed' ? lb('noKnown') : lb('none')}
				</p>
			{/if}
		</section>
	{/if}

	{#each sections as section (section.key)}
		<section
			class="rounded-xl border border-[var(--sc-border)] bg-white p-4"
			aria-labelledby="e-{section.key}"
		>
			<h2 id="e-{section.key}" class="font-bold {section.alert ? 'text-[var(--ct-alert)]' : ''}">
				{l(section.key)}
			</h2>
			{@render lines(section.lines)}
		</section>
	{/each}

	{#if card.emergencyContacts?.length}
		<section
			class="rounded-xl border border-[var(--sc-border)] bg-white p-4"
			aria-labelledby="e-contacts"
		>
			<h2 id="e-contacts" class="font-bold">{l('f_emergencyContacts')}</h2>
			<ul class="mt-2 space-y-2">
				{#each card.emergencyContacts as contact, i (i)}
					<li class="flex flex-wrap items-center justify-between gap-2">
						<span
							>{contact.name} <span class="text-[var(--sc-muted)]">({contact.relation})</span></span
						>
						<a
							href="tel:{contact.phone}"
							class="inline-flex min-h-11 items-center gap-2 rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white!"
							><Phone size={16} />{l('eCall')} {contact.phone}</a
						>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<footer class="space-y-1 px-1 pb-6 text-xs text-[var(--sc-muted)]">
		<p>{l('eAsOf')}: {asOf}. {card.notice}</p>
		<p>{l('eNoPin')}</p>
	</footer>
</main>
