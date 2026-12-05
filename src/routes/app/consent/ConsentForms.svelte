<script lang="ts">
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';
	import Button from '$lib/components/ui/button.svelte';
	import { t, type Lang } from '$lib/i18n';
	import { circle } from '$lib/i18n/circle';
	import { toE164 } from '$lib/safe-next';

	// Used by /app/onboarding (step 3) and /app/consent. Both pages expose the same actions.
	let { lang, onrecorded }: { lang: Lang; onrecorded?: () => void } = $props();
	const tr = (key: keyof typeof circle) => t(circle, key, lang);

	let method = $state<'patient' | 'guardian'>('patient');
	let otpStep = $state<'phone' | 'code'>('phone');
	let phone = $state('');
	let demo = $state(false);
	let pending = $state(false);
	let errorMessage = $state('');
	let errorField = $state<string | null>(null);

	const submit: SubmitFunction = ({ formData, cancel }) => {
		// The phone step only (the code step re-sends the already checked number).
		const typed = formData.get('phone');
		if (typeof typed === 'string' && !formData.has('code') && !toE164(typed)) {
			errorMessage = tr('phoneInvalid');
			errorField = 'phone';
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
			if (result.type === 'success' && result.data?.step === 'code') {
				phone = String(result.data.phone ?? '');
				demo = Boolean(result.data.demo);
				otpStep = 'code';
				return;
			}
			if (result.type === 'success' && result.data?.step === 'recorded') onrecorded?.();
			await update({ reset: false });
		};
	};

	function choose(next: 'patient' | 'guardian') {
		method = next;
		errorMessage = '';
		errorField = null;
	}
</script>

<div class="space-y-4">
	<p class="text-sm text-[var(--sc-muted)]">{tr('consentWhy')}</p>

	<div class="grid grid-cols-2 gap-2" role="group" aria-label={tr('consentTitle')}>
		<Button
			variant={method === 'patient' ? 'primary' : 'secondary'}
			class="w-full !whitespace-normal"
			aria-pressed={method === 'patient'}
			onclick={() => choose('patient')}>{tr('methodPatient')}</Button
		>
		<Button
			variant={method === 'guardian' ? 'primary' : 'secondary'}
			class="w-full !whitespace-normal"
			aria-pressed={method === 'guardian'}
			onclick={() => choose('guardian')}>{tr('methodGuardian')}</Button
		>
	</div>

	{#if method === 'patient'}
		{#if otpStep === 'phone'}
			<form
				method="POST"
				action="?/sendPatientOtp"
				use:enhance={submit}
				class="space-y-3"
				novalidate
			>
				<label class="block">
					<span class="mb-1 block text-sm font-semibold">{tr('patientPhone')}</span>
					<input
						class="w-full rounded-lg border-slate-300 px-3 py-3 text-base"
						type="tel"
						name="phone"
						inputmode="numeric"
						autocomplete="off"
						placeholder="+91 98765 43210"
						required
						aria-invalid={errorMessage ? 'true' : undefined}
						aria-describedby="consent-phone-hint{errorMessage ? ' consent-error' : ''}"
					/>
					<span id="consent-phone-hint" class="mt-1 block text-xs text-[var(--sc-muted)]"
						>{tr('patientPhoneHint')}</span
					>
				</label>
				<Button type="submit" size="lg" class="w-full" disabled={pending}>
					{pending ? tr('sendingCode') : tr('sendCode')}
				</Button>
			</form>
		{:else}
			<form
				method="POST"
				action="?/verifyPatientOtp"
				use:enhance={submit}
				class="space-y-3"
				novalidate
			>
				<p class="text-sm">{tr('codeSentTo').replace('{phone}', phone)}</p>
				{#if demo}<p class="text-xs text-[var(--sc-muted)]">{tr('demoCode')}</p>{/if}
				<input type="hidden" name="phone" value={phone} />
				<label class="block">
					<span class="mb-1 block text-sm font-semibold">{tr('code')}</span>
					<input
						class="w-full rounded-lg border-slate-300 px-3 py-3 text-base tracking-[0.4em]"
						type="text"
						name="code"
						inputmode="numeric"
						autocomplete="one-time-code"
						maxlength="6"
						pattern={'[0-9]{6}'}
						required
						aria-invalid={errorMessage ? 'true' : undefined}
						aria-describedby={errorMessage ? 'consent-error' : undefined}
					/>
				</label>
				<Button type="submit" size="lg" class="w-full" disabled={pending}>
					{pending ? tr('checking') : tr('confirmConsent')}
				</Button>
				<Button
					variant="ghost"
					class="w-full"
					disabled={pending}
					onclick={() => {
						otpStep = 'phone';
						errorMessage = '';
					}}>{tr('differentNumber')}</Button
				>
			</form>
		{/if}
	{:else}
		<form
			method="POST"
			action="?/declareGuardian"
			use:enhance={submit}
			class="space-y-3"
			novalidate
		>
			<label class="block">
				<span class="mb-1 block text-sm font-semibold">{tr('guardianRelation')}</span>
				<input
					class="w-full rounded-lg border-slate-300 px-3 py-3 text-base"
					type="text"
					name="relation"
					maxlength="60"
					placeholder={tr('guardianRelationHint')}
					required
					aria-invalid={errorField === 'relation' ? 'true' : undefined}
					aria-describedby={errorMessage ? 'consent-error' : undefined}
				/>
			</label>
			<label
				class="flex min-h-11 items-start gap-3 rounded-lg border border-[var(--sc-border)] p-3"
			>
				<input
					type="checkbox"
					name="declaration"
					class="mt-1 h-5 w-5 shrink-0 rounded border-slate-300"
					required
					aria-invalid={errorField === 'declaration' ? 'true' : undefined}
				/>
				<span class="text-sm">{tr('guardianDeclaration')}</span>
			</label>
			<Button type="submit" size="lg" class="w-full" disabled={pending}>
				{pending ? tr('saving') : tr('signDeclaration')}
			</Button>
		</form>
	{/if}

	{#if errorMessage}
		<p id="consent-error" role="alert" class="text-sm font-semibold text-rose-700">
			{errorMessage}
		</p>
	{/if}
</div>
