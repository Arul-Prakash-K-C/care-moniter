<script lang="ts">
	import { goto } from '$app/navigation';
	import { authClient } from '$lib/auth-client';
	import Button from '$lib/components/ui/button.svelte';
	import { t } from '$lib/i18n';
	import { signIn } from '$lib/i18n/sign-in';
	import { toE164 } from '$lib/safe-next';

	let { data } = $props();
	const tr = (key: keyof typeof signIn) => t(signIn, key, data.lang);

	// Same shape as the server check (Better Auth validates again).
	const emailPattern = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

	let channel = $state<'phone' | 'email'>('phone');
	let step = $state<'enter' | 'code'>('enter');
	let phoneInput = $state('');
	let emailInput = $state('');
	/** The E.164 phone or lowercased email the code was sent to. */
	let sentTo = $state('');
	let code = $state('');
	let pending = $state(false);
	let errorMessage = $state('');
	let notice = $state('');

	type AuthError = { status?: number; code?: string; message?: string } | null;

	function describe(error: NonNullable<AuthError>) {
		if (error.code === 'INVALID_OTP' || error.code === 'OTP_NOT_FOUND') return tr('wrongCode');
		if (error.code === 'OTP_EXPIRED') return tr('expired');
		if (error.code === 'TOO_MANY_ATTEMPTS') return tr('tooManyAttempts');
		if (error.status === 429) return tr('rateLimited');
		if (error.status === 503) return tr('notConfigured');
		if (error.status === 502) return tr('sendFailed');
		return data.lang === 'en' && error.message ? error.message : tr('genericError');
	}

	function choose(next: 'phone' | 'email') {
		channel = next;
		step = 'enter';
		code = '';
		errorMessage = '';
		notice = '';
	}

	async function requestCode(to: string): Promise<AuthError> {
		return channel === 'phone'
			? (await authClient.phoneNumber.sendOtp({ phoneNumber: to })).error
			: (await authClient.emailOtp.sendVerificationOtp({ email: to, type: 'sign-in' })).error;
	}

	async function sendCode(event: SubmitEvent) {
		event.preventDefault();
		errorMessage = '';
		notice = '';
		const value =
			channel === 'phone' ? toE164(phoneInput) : emailInput.trim().toLowerCase() || null;
		if (!value || (channel === 'email' && !emailPattern.test(value))) {
			errorMessage = tr(channel === 'phone' ? 'phoneInvalid' : 'emailInvalid');
			return;
		}
		pending = true;
		try {
			const error = await requestCode(value);
			if (error) {
				errorMessage = describe(error);
				return;
			}
			sentTo = value;
			step = 'code';
		} catch {
			errorMessage = tr('networkError');
		} finally {
			pending = false;
		}
	}

	async function resendCode() {
		errorMessage = '';
		notice = '';
		pending = true;
		try {
			const error = await requestCode(sentTo);
			if (error) errorMessage = describe(error);
			else {
				code = '';
				notice = tr('resent');
			}
		} catch {
			errorMessage = tr('networkError');
		} finally {
			pending = false;
		}
	}

	async function verifyCode(event: SubmitEvent) {
		event.preventDefault();
		errorMessage = '';
		notice = '';
		if (!/^\d{6}$/.test(code)) {
			errorMessage = tr('codeInvalid');
			return;
		}
		pending = true;
		try {
			const { error } =
				channel === 'phone'
					? await authClient.phoneNumber.verify({ phoneNumber: sentTo, code })
					: await authClient.signIn.emailOtp({ email: sentTo, otp: code });
			if (error) {
				errorMessage = describe(error);
				return;
			}
			// Same rules for both channels: /app (or `next`); the app layout sends a user with no
			// circle to onboarding.
			await goto(data.next, { invalidateAll: true });
		} catch {
			errorMessage = tr('networkError');
		} finally {
			pending = false;
		}
	}
</script>

<svelte:head><title>{tr('pageTitle')}</title></svelte:head>

<main
	lang={data.lang}
	class="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]"
>
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
	<a href="/" class="text-lg font-extrabold text-[var(--sc-primary)] no-underline">CareThread</a>
	<div class="rounded-2xl border border-[var(--sc-border)] bg-white p-5 shadow-xs">
		<h1 class="mb-3 text-xl font-bold">{tr('title')}</h1>
		<div
			role="group"
			aria-label={tr('channel')}
			class="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1"
		>
			{#each [['phone', tr('phoneTab')], ['email', tr('emailTab')]] as [value, label] (value)}
				<button
					type="button"
					class="min-h-11 rounded-md text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 {channel ===
					value
						? 'bg-white text-[var(--sc-primary)] shadow-xs'
						: 'text-[var(--sc-muted)]'}"
					aria-pressed={channel === value}
					disabled={pending}
					onclick={() => choose(value as 'phone' | 'email')}>{label}</button
				>
			{/each}
		</div>
		{#if step === 'enter'}
			<p class="mb-4 text-sm text-[var(--sc-muted)]">
				{tr(channel === 'phone' ? 'phoneHelp' : 'emailHelp')}
			</p>
			<form onsubmit={sendCode} class="space-y-4" novalidate>
				{#if channel === 'phone'}
					<label class="block">
						<span class="mb-1 block text-sm font-semibold">{tr('phoneLabel')}</span>
						<input
							class="w-full rounded-lg border-slate-300 px-3 py-3"
							type="tel"
							name="phone"
							inputmode="numeric"
							autocomplete="tel"
							placeholder="+91 98765 43210"
							required
							bind:value={phoneInput}
							aria-invalid={errorMessage ? 'true' : undefined}
							aria-describedby={errorMessage ? 'sign-in-error' : undefined}
						/>
					</label>
				{:else}
					<label class="block">
						<span class="mb-1 block text-sm font-semibold">{tr('emailLabel')}</span>
						<input
							class="w-full rounded-lg border-slate-300 px-3 py-3"
							type="email"
							name="email"
							inputmode="email"
							autocomplete="email"
							autocapitalize="none"
							spellcheck="false"
							placeholder="name@example.com"
							required
							bind:value={emailInput}
							aria-invalid={errorMessage ? 'true' : undefined}
							aria-describedby={errorMessage ? 'sign-in-error' : undefined}
						/>
					</label>
				{/if}
				<Button type="submit" size="lg" class="w-full" disabled={pending}>
					{pending ? tr('sending') : tr('sendCode')}
				</Button>
			</form>
		{:else}
			<p class="mb-4 text-sm break-words text-[var(--sc-muted)]">
				{tr('codeSentTo').replace('{to}', sentTo)}
			</p>
			<form onsubmit={verifyCode} class="space-y-4" novalidate>
				<label class="block">
					<span class="mb-1 block text-sm font-semibold">{tr('codeLabel')}</span>
					<input
						class="w-full rounded-lg border-slate-300 px-3 py-3 tracking-[0.4em]"
						type="text"
						name="code"
						inputmode="numeric"
						autocomplete="one-time-code"
						maxlength="6"
						pattern={'[0-9]{6}'}
						required
						bind:value={code}
						aria-invalid={errorMessage ? 'true' : undefined}
						aria-describedby={errorMessage ? 'sign-in-error' : undefined}
					/>
				</label>
				<Button type="submit" size="lg" class="w-full" disabled={pending}>
					{pending ? tr('checking') : tr('verify')}
				</Button>
				<div class="grid gap-2 sm:grid-cols-2">
					<Button variant="secondary" class="w-full" disabled={pending} onclick={resendCode}>
						{tr('resend')}
					</Button>
					<Button variant="ghost" class="w-full" disabled={pending} onclick={() => choose(channel)}
						>{tr(channel === 'phone' ? 'otherPhone' : 'otherEmail')}</Button
					>
				</div>
			</form>
		{/if}
		{#if notice}
			<p role="status" class="mt-4 text-sm font-semibold text-teal-800">{notice}</p>
		{/if}
		{#if errorMessage}
			<p id="sign-in-error" role="alert" class="mt-4 text-sm font-semibold text-rose-700">
				{errorMessage}
			</p>
		{/if}
	</div>
	<p class="text-center text-xs text-[var(--sc-muted)]">{tr('footer')}</p>
</main>
