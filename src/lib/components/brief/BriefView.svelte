<script lang="ts">
	// Foundation renderer with the final props contract; the brief agent polishes the layout.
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
		allergies: { en: 'Allergies', ta: 'ஒவ்வாமைகள்' },
		bloodThinning: { en: 'Blood-thinning medicines', ta: 'இரத்தம் மெலிக்கும் மருந்துகள்' },
		conditions: { en: 'Conditions', ta: 'நோய்கள்' },
		otherMedicines: { en: 'Other current medicines', ta: 'பிற தற்போதைய மருந்துகள்' },
		recentAdmissions: { en: 'Recent admissions', ta: 'சமீபத்திய அனுமதிகள்' },
		latestResults: { en: 'Latest results', ta: 'சமீபத்திய முடிவுகள்' },
		baseline: { en: 'Baseline function and devices', ta: 'அடிப்படை நிலை மற்றும் சாதனங்கள்' },
		tonight: { en: 'Tonight', ta: 'இன்று இரவு' },
		gaps: { en: 'Gaps in the records', ta: 'பதிவுகளில் இடைவெளிகள்' },
		verified: { en: 'Family-verified', ta: 'குடும்பம் சரிபார்த்தது' },
		auto: { en: 'From record, not yet checked', ta: 'பதிவிலிருந்து, இன்னும் சரிபார்க்கவில்லை' },
		source: { en: 'Show source', ta: 'மூலத்தைக் காட்டு' },
		none: { en: 'Nothing recorded', ta: 'எதுவும் பதிவு இல்லை' },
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
	const when = (iso: string) =>
		new Date(iso).toLocaleString(lang === 'ta' ? 'ta-IN' : 'en-IN', {
			dateStyle: 'medium',
			timeStyle: 'short'
		});

	const sections = $derived([
		{ key: 'bloodThinning', lines: brief.bloodThinning },
		{ key: 'conditions', lines: brief.conditions },
		{ key: 'otherMedicines', lines: brief.otherMedicines },
		{ key: 'recentAdmissions', lines: brief.recentAdmissions },
		{ key: 'latestResults', lines: brief.latestResults },
		{ key: 'baseline', lines: brief.baseline }
	] as const);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- every href here is a same-app path built in code. -->

{#snippet line(item: BriefLine)}
	{@const href = item.source ? sourceHref(item.source) : null}
	<li class="flex flex-wrap items-baseline gap-x-2 gap-y-1 py-2">
		<span class={item.emphasis === 'alert' ? 'font-semibold text-[var(--ct-alert)]' : ''}
			>{item.text}</span
		>
		<span
			class="rounded-full border px-2 py-0.5 text-[11px] font-semibold {item.verification ===
			'verified'
				? 'border-emerald-200 bg-emerald-50 text-emerald-700'
				: 'border-amber-200 bg-amber-50 text-amber-800'}"
		>
			{item.verification === 'verified' ? l('verified') : l('auto')}
		</span>
		{#if href}
			<a
				{href}
				class="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--sc-primary)] underline"
				>{l('source')}<span class="sr-only">: {item.text}</span></a
			>
		{/if}
	</li>
{/snippet}

{#snippet list(lines: BriefLine[])}
	{#if lines.length}
		<ul class="divide-y divide-[var(--sc-border)]">
			{#each lines as item, i (i)}{@render line(item)}{/each}
		</ul>
	{:else}
		<p class="py-2 text-sm text-[var(--sc-muted)]">{l('none')}</p>
	{/if}
{/snippet}

<article class="space-y-4 text-[15px] text-[var(--sc-ink)]" aria-label={brief.header.name}>
	<header class="rounded-xl border border-[var(--sc-border)] bg-white p-4">
		<h2 class="text-xl font-bold">{brief.header.name}</h2>
		<dl class="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
			{#if brief.header.age !== null}<div>
					<dt class="inline text-[var(--sc-muted)]">{l('age')}:</dt>
					<dd class="inline">{brief.header.age}</dd>
				</div>{/if}
			{#if brief.header.sex}<div>
					<dt class="inline text-[var(--sc-muted)]">{l('sex')}:</dt>
					<dd class="inline">{brief.header.sex}</dd>
				</div>{/if}
			{#if brief.header.preferredLanguage}<div>
					<dt class="inline text-[var(--sc-muted)]">{l('language')}:</dt>
					<dd class="inline">{brief.header.preferredLanguage}</dd>
				</div>{/if}
		</dl>
		{#if brief.header.emergencyContacts.length}
			<p class="mt-2 text-sm">
				<span class="text-[var(--sc-muted)]">{l('contacts')}:</span>
				{#each brief.header.emergencyContacts as contact, i (i)}
					<span class="mr-3 inline-block"
						>{contact.name} ({contact.relation})
						<a class="font-semibold underline" href="tel:{contact.phone}">{contact.phone}</a></span
					>
				{/each}
			</p>
		{/if}
		<p class="mt-2 text-xs text-[var(--sc-muted)]">
			{l('generated')}: {when(brief.header.generatedAt)} · {brief.header.notice}
		</p>
	</header>

	<section
		class="rounded-xl border border-[var(--sc-border)] bg-white p-4"
		aria-labelledby="brief-allergies"
	>
		<h3 id="brief-allergies" class="font-bold text-[var(--ct-alert)]">{l('allergies')}</h3>
		{#if brief.allergies.status === 'listed'}
			{@render list(brief.allergies.lines)}
		{:else if brief.allergies.status === 'none_confirmed' && brief.allergies.confirmedAt}
			<p class="py-2 text-sm">
				{l('noKnownAllergies').replace('{date}', when(brief.allergies.confirmedAt))}
			</p>
		{:else}
			<p class="py-2 text-sm">{l('noAllergies')}</p>
		{/if}
	</section>

	{#each sections as section (section.key)}
		<section
			class="rounded-xl border border-[var(--sc-border)] bg-white p-4"
			aria-labelledby="brief-{section.key}"
		>
			<h3 id="brief-{section.key}" class="font-bold">{l(section.key)}</h3>
			{@render list(section.lines)}
		</section>
	{/each}

	<section
		class="rounded-xl border border-[var(--sc-border)] bg-white p-4"
		aria-labelledby="brief-tonight"
	>
		<h3 id="brief-tonight" class="font-bold">{l('tonight')}</h3>
		{#if brief.tonight.lastSeenNormalAt}
			<p class="py-1 text-sm">{l('lastSeenNormal')}: {when(brief.tonight.lastSeenNormalAt)}</p>
		{/if}
		{@render list(brief.tonight.lines)}
	</section>

	<section
		class="rounded-xl border border-[var(--sc-border)] bg-white p-4"
		aria-labelledby="brief-gaps"
	>
		<h3 id="brief-gaps" class="font-bold text-[var(--ct-alert)]">{l('gaps')}</h3>
		{@render list(brief.gaps)}
	</section>
</article>
