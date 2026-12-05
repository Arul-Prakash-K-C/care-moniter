<script lang="ts">
	import { authClient } from '$lib/auth-client';
	import Button from '$lib/components/ui/button.svelte';
	import { t, type Lang } from '$lib/i18n';
	import { circle } from '$lib/i18n/circle';

	// A fresh OTP sign-in on the user's own phone or email (whichever the account uses). Verifying
	// creates a new session, which is what requireRecentVerification checks; then the caller
	// retries the export or delete.
	let {
		lang,
		phone,
		email,
		onverified
	}: { lang: Lang; phone: string | null; email: string | null; onverified: () => void } = $props();
	const tr = (key: keyof typeof circle) => t(circle, key, lang);

	let sent = $state(false);
	let code = $state('');
	let pending = $state(false);
	let errorMessage = $state('');

	async function send() {
		pending = true;
		errorMessage = '';
		try {
			const { error } = phone
				? await authClient.phoneNumber.sendOtp({ phoneNumber: phone })
				: await authClient.emailOtp.sendVerificationOtp({ email: email ?? '', type: 'sign-in' });
			if (error) errorMessage = error.message ?? tr('genericError');
			else sent = true;
		} catch {
			errorMessage = tr('networkError');
		} finally {
			pending = false;
		}
	}

	async function verify(event: SubmitEvent) {
		event.preventDefault();
		if (!/^\d{6}$/.test(code)) {
			errorMessage = tr('code');
			return;
		}
		pending = true;
		errorMessage = '';
		try {
			const { error } = phone
				? await authClient.phoneNumber.verify({ phoneNumber: phone, code })
				: await authClient.signIn.emailOtp({ email: email ?? '', otp: code });
			if (error) errorMessage = error.message ?? tr('genericError');
			else onverified();
		} catch {
			errorMessage = tr('networkError');
		} finally {
			pending = false;
		}
	}
</script>

<div class="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3">
	<p class="text-sm font-semibold">{tr('reverifyTitle')}</p>
	<p class="text-sm">{tr(phone ? 'reverifyHelp' : 'reverifyHelpEmail')}</p>
	{#if !sent}
		<Button onclick={send} disabled={pending}>{pending ? tr('sendingCode') : tr('sendCode')}</Button
		>
	{:else}
		<form onsubmit={verify} class="space-y-3" novalidate>
			<label class="block">
				<span class="mb-1 block text-sm font-semibold">{tr('code')}</span>
				<input
					class="w-full rounded-lg border-slate-300 px-3 py-3 text-base tracking-[0.4em]"
					type="text"
					inputmode="numeric"
					autocomplete="one-time-code"
					maxlength="6"
					bind:value={code}
					aria-invalid={errorMessage ? 'true' : undefined}
				/>
			</label>
			<Button type="submit" disabled={pending}
				>{pending ? tr('checking') : tr('verifyAndContinue')}</Button
			>
		</form>
	{/if}
	{#if errorMessage}
		<p role="alert" class="text-sm font-semibold text-rose-700">{errorMessage}</p>
	{/if}
</div>
