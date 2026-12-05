<script lang="ts">
	// The Emergency Visit Brief (MASTER_PROMPT section 8), shared by /app/brief and the clinician
	// view. Sections 1–3 (header, allergies, blood thinners) are compact so they fit one phone
	// screen; the rest stack on phones and sit in two columns on laptops.
	import { CircleCheck, CircleDashed, FileText, Phone } from '@lucide/svelte';
	import { t, type Dict, type Lang } from '$lib/i18n';
	import type { BriefLine, EmergencyBrief, FactRef } from '$lib/types/care';

	let {
		brief,
		sourceHref,
		lang
	}: {
		brief: EmergencyBrief;
		/** Link to the source page for a line, or null when the viewer may not open sources. */
		sourceHref: (ref: FactRef) => string | null;
		lang: Lang;
	} = $props();

	const labels = {
		title: { en: 'Emergency Visit Brief', ta: 'அவசர வருகைச் சுருக்கம்' },
		allergies: { en: 'Allergies', ta: 'ஒவ்வாமைகள்' },
		bloodThinning: { en: 'Blood-thinning medicines', ta: 'இரத்தம் மெலிக்கும் மருந்துகள்' },
		conditions: { en: 'Conditions', ta: 'நோய்கள்' },
		otherMedicines: { en: 'Other current medicines', ta: 'பிற தற்போதைய மருந்துகள்' },
		recentAdmissions: {
			en: 'Recent admissions (24 months)',
			ta: 'சமீபத்திய அனுமதிகள் (24 மாதங்கள்)'
		},
		latestResults: {
			en: 'Latest results (12 months, as printed)',
			ta: 'சமீபத்திய முடிவுகள் (12 மாதங்கள், அச்சிட்டபடி)'
		},
		baseline: { en: 'Baseline function and devices', ta: 'அடிப்படை நிலை மற்றும் சாதனங்கள்' },
		tonight: { en: 'Tonight', ta: 'இன்று இரவு' },
		gaps: { en: 'Gaps in the records', ta: 'பதிவுகளில் இடைவெளிகள்' },
		verified: { en: 'Family-verified', ta: 'குடும்பம் சரிபார்த்தது' },
		auto: { en: 'From record, not yet checked', ta: 'பதிவிலிருந்து, இன்னும் சரிபார்க்கவில்லை' },
		source: { en: 'Show source', ta: 'மூலத்தைக் காட்டு' },
		none: { en: 'Nothing recorded', ta: 'எதுவும் பதிவு இல்லை' },
		noneBloodThinning: { en: 'None recorded', ta: 'எதுவும் பதிவு இல்லை' },
		noGaps: { en: 'None found', ta: 'எதுவும் இல்லை' },
		noAllergies: { en: 'No allergies recorded', ta: 'ஒவ்வாமை எதுவும் பதிவு இல்லை' },
		noKnownAllergies: {
			en: 'No known allergies (confirmed by family on {date})',
			ta: 'அறியப்பட்ட ஒவ்வாமை இல்லை (குடும்பம் {date} அன்று உறுதிப்படுத்தியது)'
		},
		age: { en: 'Age', ta: 'வயது' },
		sex: { en: 'Sex', ta: 'பாலினம்' },
		language: { en: 'Language', ta: 'மொழி' },
		contacts: { en: 'Emergency contacts', ta: 'அவசர தொடர்புகள்' },
		generated: { en: 'Generated', ta: 'உருவாக்கப்பட்டது' },
		lastSeenNormal: { en: 'Last seen normal', ta: 'கடைசியாக இயல்பாகக் காணப்பட்டது' }
	} satisfies Dict;
	const l = (key: keyof typeof labels) => t(labels, key, lang);
	const when = (iso: string, timeStyle: 'short' | undefined = 'short') =>
		new Date(iso).toLocaleString(lang === 'ta' ? 'ta-IN' : 'en-IN', {
			dateStyle: 'medium',
			timeStyle,
			timeZone: 'Asia/Kolkata'
		});

	const sections = $derived([
		{ key: 'conditions', lines: brief.conditions },
		{ key: 'otherMedicines', lines: brief.otherMedicines },
		{ key: 'recentAdmissions', lines: brief.recentAdmissions },
		{ key: 'latestResults', lines: brief.latestResults },
		{ key: 'baseline', lines: brief.baseline }
	] as const);
	const meta = $derived(
		[
			brief.header.age !== null && `${l('age')} ${brief.header.age}`,
			brief.header.sex && `${l('sex')}: ${brief.header.sex}`,
			brief.header.preferredLanguage && `${l('language')}: ${brief.header.preferredLanguage}`
		].filter(Boolean)
	);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- every href here is a same-app path built in code. -->

{#snippet line(item: BriefLine)}
	{@const href = item.source ? sourceHref(item.source) : null}
	<li class="py-1.5">
		<p class={item.emphasis === 'alert' ? 'font-semibold text-[var(--ct-alert)]' : ''}>
			{item.text}
		</p>
		<div class="flex flex-wrap items-center gap-x-3">
			<span
				class="inline-flex items-center gap-1 text-xs font-semibold {item.verification ===
				'verified'
					? 'text-emerald-700'
					: 'text-amber-800'}"
			>
				{#if item.verification === 'verified'}
					<CircleCheck size={14} aria-hidden="true" />{l('verified')}
				{:else}
					<CircleDashed size={14} aria-hidden="true" />{l('auto')}
				{/if}
			</span>
			{#if href}
				<a
					{href}
					class="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-[var(--sc-primary)] underline underline-offset-2"
					><FileText size={14} aria-hidden="true" />{l('source')}<span class="sr-only"
						>: {item.text}</span
					></a
				>
			{/if}
		</div>
	</li>
{/snippet}

{#snippet list(lines: BriefLine[], empty: string)}
	{#if lines.length}
		<ul class="divide-y divide-[var(--sc-border)]">
			{#each lines as item, i (i)}{@render line(item)}{/each}
		</ul>
	{:else}
		<p class="py-1.5 text-sm text-[var(--sc-muted)]">{empty}</p>
	{/if}
{/snippet}

<article class="space-y-3 text-[15px] leading-snug text-[var(--sc-ink)]" aria-label={l('title')}>
	<header class="rounded-xl border border-[var(--sc-border)] bg-white px-4 py-3">
		<h2 class="text-xl font-bold break-words">{brief.header.name}</h2>
		{#if meta.length}<p class="text-sm">{meta.join(' · ')}</p>{/if}
		{#if brief.header.emergencyContacts.length}
			<ul class="mt-1 flex flex-wrap gap-x-3" aria-label={l('contacts')}>
				{#each brief.header.emergencyContacts as contact, i (i)}
					<li>
						<a class="inline-flex min-h-11 items-center gap-1 text-sm" href="tel:{contact.phone}">
							<Phone size={14} aria-hidden="true" />
							<span>{contact.name} ({contact.relation})</span>
							<span class="font-semibold underline">{contact.phone}</span>
						</a>
					</li>
				{/each}
			</ul>
		{/if}
		<p class="mt-1 text-xs text-[var(--sc-muted)]">
			{l('generated')}: {when(brief.header.generatedAt)} · {brief.header.notice}
		</p>
	</header>

	<section
		class="rounded-xl border border-l-4 border-[var(--sc-border)] border-l-[var(--ct-alert)] bg-white px-4 py-3"
		aria-labelledby="brief-allergies"
	>
		<h3 id="brief-allergies" class="font-bold text-[var(--ct-alert)]">{l('allergies')}</h3>
		{#if brief.allergies.status === 'listed'}
			{@render list(brief.allergies.lines, l('noAllergies'))}
		{:else if brief.allergies.status === 'none_confirmed' && brief.allergies.confirmedAt}
			<p class="py-1.5 text-sm">
				{l('noKnownAllergies').replace('{date}', when(brief.allergies.confirmedAt, undefined))}
			</p>
		{:else}
			<p class="py-1.5 text-sm">{l('noAllergies')}</p>
		{/if}
	</section>

	<section
		class="rounded-xl border border-l-4 border-[var(--sc-border)] border-l-[var(--ct-alert)] bg-white px-4 py-3"
		aria-labelledby="brief-bloodThinning"
	>
		<h3 id="brief-bloodThinning" class="font-bold text-[var(--ct-alert)]">{l('bloodThinning')}</h3>
		{@render list(brief.bloodThinning, l('noneBloodThinning'))}
	</section>

	<div class="grid gap-3 lg:grid-cols-2">
		{#each sections as section (section.key)}
			<section
				class="rounded-xl border border-[var(--sc-border)] bg-white px-4 py-3"
				aria-labelledby="brief-{section.key}"
			>
				<h3 id="brief-{section.key}" class="font-bold">{l(section.key)}</h3>
				{@render list(section.lines, l('none'))}
			</section>
		{/each}

		<section
			class="rounded-xl border border-[var(--sc-border)] bg-white px-4 py-3"
			aria-labelledby="brief-tonight"
		>
			<h3 id="brief-tonight" class="font-bold">{l('tonight')}</h3>
			{#if brief.tonight.lastSeenNormalAt}
				<p class="py-1.5 text-sm font-semibold">
					{l('lastSeenNormal')}: {when(brief.tonight.lastSeenNormalAt)}
				</p>
			{/if}
			{#if brief.tonight.lines.length || !brief.tonight.lastSeenNormalAt}
				{@render list(brief.tonight.lines, l('none'))}
			{/if}
		</section>

		<section
			class="rounded-xl border border-[var(--sc-border)] bg-white px-4 py-3 lg:col-span-2"
			aria-labelledby="brief-gaps"
		>
			<h3 id="brief-gaps" class="font-bold">{l('gaps')}</h3>
			{@render list(brief.gaps, l('noGaps'))}
		</section>
	</div>
</article>
