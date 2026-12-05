<script lang="ts">
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';
	import Button from '$lib/components/ui/button.svelte';
	import Card from '$lib/components/ui/card.svelte';
	import PageContainer from '$lib/components/ui/page-container.svelte';
	import PageHeader from '$lib/components/ui/page-header.svelte';
	import { t } from '$lib/i18n';
	import { circle } from '$lib/i18n/circle';
	import { toE164 } from '$lib/safe-next';
	import InviteForm from '../circle/InviteForm.svelte';
	import ConsentForms from '../consent/ConsentForms.svelte';

	let { data } = $props();
	const tr = (key: keyof typeof circle) => t(circle, key, data.lang);
	const stepNo = $derived(data.step === 'circle' ? 1 : data.step === 'consent' ? 3 : 4);

	let pending = $state(false);
	let errorMessage = $state('');
	let errorField = $state<string | null>(null);

	const create: SubmitFunction = ({ formData, cancel }) => {
		const contactPhone = String(formData.get('contactPhone') ?? '').trim();
		if (contactPhone && !toE164(contactPhone)) {
			errorMessage = tr('phoneInvalid');
			errorField = 'contactPhone';
			cancel();
			return;
		}
		pending = true;
		errorMessage = '';
		errorField = null;
		return async ({ result, update }) => {
			pending = false;
			if (result.type === 'failure') {
				errorMessage = String(result.data?.message ?? tr('genericError'));
				errorField = (result.data?.field as string | null) ?? null;
				return;
			}
			if (result.type === 'error') {
				errorMessage = tr('genericError');
				return;
			}
			await update();
		};
	};

	const invalid = (field: string) => (errorField === field ? 'true' : undefined);
	const input = 'w-full rounded-lg border-slate-300 px-3 py-3 text-base';
	const labelText = 'mb-1 block text-sm font-semibold';
</script>

<svelte:head><title>{tr('onboardingTitle')} · CareThread</title></svelte:head>

<PageContainer class="max-w-xl">
	<PageHeader kicker={tr('stepOf').replace('{n}', String(stepNo))} title={tr('onboardingTitle')} />

	<ol class="grid grid-cols-4 gap-1" aria-label={tr('onboardingTitle')}>
		{#each [1, 2, 3, 4] as n (n)}
			<li
				class="h-1.5 rounded-full {n <= stepNo || (data.step === 'circle' && n === 2)
					? 'bg-[var(--sc-primary)]'
					: 'bg-[var(--sc-border)]'}"
				aria-current={n === stepNo ? 'step' : undefined}
			>
				<span class="sr-only">{n}</span>
			</li>
		{/each}
	</ol>

	{#if data.step === 'circle'}
		<p class="text-sm text-[var(--sc-muted)]">{tr('onboardingIntro')}</p>
		<form method="POST" action="?/create" use:enhance={create} class="space-y-5" novalidate>
			{#if data.another}<input type="hidden" name="another" value="1" />{/if}
			<Card>
				<fieldset class="space-y-4">
					<legend class="mb-2 text-base font-bold">1. {tr('stepCircle')}</legend>
					<label class="block">
						<span class={labelText}>{tr('circleName')}</span>
						<input
							class={input}
							name="circleName"
							maxlength="80"
							required
							placeholder={tr('circleNameHint')}
							aria-invalid={invalid('circleName')}
						/>
					</label>
				</fieldset>
			</Card>
			<Card>
				<fieldset class="space-y-4">
					<legend class="mb-2 text-base font-bold">2. {tr('stepPatient')}</legend>
					<label class="block">
						<span class={labelText}>{tr('patientName')}</span>
						<input
							class={input}
							name="displayName"
							maxlength="100"
							required
							autocomplete="off"
							aria-invalid={invalid('displayName')}
						/>
					</label>
					<div class="grid gap-4 sm:grid-cols-2">
						<label class="block">
							<span class={labelText}>{tr('dateOfBirth')}</span>
							<input
								class={input}
								type="date"
								name="dateOfBirth"
								min="1900-01-01"
								aria-invalid={invalid('dateOfBirth')}
							/>
						</label>
						<label class="block">
							<span class={labelText}>{tr('sex')}</span>
							<select class={input} name="sex">
								<option value="">{tr('notSaid')}</option>
								<option value="male">{tr('sexMale')}</option>
								<option value="female">{tr('sexFemale')}</option>
								<option value="other">{tr('sexOther')}</option>
							</select>
						</label>
						<label class="block">
							<span class={labelText}>{tr('preferredLanguage')}</span>
							<select class={input} name="preferredLanguage">
								<option value="ta">{tr('langTamil')}</option>
								<option value="en">{tr('langEnglish')}</option>
								<option value="other">{tr('langOther')}</option>
							</select>
						</label>
						<label class="block">
							<span class={labelText}>{tr('bloodGroup')}</span>
							<select class={input} name="bloodGroup">
								<option value="">{tr('unknown')}</option>
								{#each ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as group (group)}
									<option value={group}>{group}</option>
								{/each}
							</select>
						</label>
					</div>
					<fieldset class="space-y-3 rounded-lg border border-[var(--sc-border)] p-3">
						<legend class="px-1 text-sm font-semibold">{tr('emergencyContact')}</legend>
						<label class="block">
							<span class={labelText}>{tr('contactName')}</span>
							<input
								class={input}
								name="contactName"
								maxlength="100"
								autocomplete="off"
								aria-invalid={invalid('contactName')}
							/>
						</label>
						<div class="grid gap-3 sm:grid-cols-2">
							<label class="block">
								<span class={labelText}>{tr('contactRelation')}</span>
								<input class={input} name="contactRelation" maxlength="60" autocomplete="off" />
							</label>
							<label class="block">
								<span class={labelText}>{tr('contactPhone')}</span>
								<input
									class={input}
									type="tel"
									name="contactPhone"
									inputmode="numeric"
									maxlength="20"
									autocomplete="off"
									aria-invalid={invalid('contactPhone')}
								/>
							</label>
						</div>
					</fieldset>
				</fieldset>
			</Card>
			{#if errorMessage}
				<p role="alert" class="text-sm font-semibold text-rose-700">{errorMessage}</p>
			{/if}
			<Button type="submit" size="lg" class="w-full" disabled={pending}>
				{pending ? tr('creating') : tr('createCircle')}
			</Button>
		</form>
	{:else if data.step === 'consent'}
		<Card>
			<h2 class="mb-3 text-base font-bold">3. {tr('stepConsent')}</h2>
			<ConsentForms lang={data.lang} />
		</Card>
	{:else}
		<Card>
			<h2 class="mb-3 text-base font-bold">4. {tr('stepInvite')}</h2>
			<InviteForm lang={data.lang} phone={data.user.phone} email={data.user.email} />
		</Card>
		<Button href="/app" size="lg" variant="secondary" class="w-full">{tr('finish')}</Button>
	{/if}
</PageContainer>
