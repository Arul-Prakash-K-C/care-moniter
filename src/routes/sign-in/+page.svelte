<script lang="ts">
	import { goto } from '$app/navigation';
	import { authClient } from '$lib/auth-client';
	import Button from '$lib/components/ui/button.svelte';
	import { toE164 } from '$lib/safe-next';

	let { data } = $props();

	let step = $state<'phone' | 'code'>('phone');
	let phoneInput = $state('');
	let phone = $state('');
	let code = $state('');
	let pending = $state(false);
	let errorMessage = $state('');

	async function sendCode(event: SubmitEvent) {
		event.preventDefault();
		errorMessage = '';
		const value = toE164(phoneInput);
		if (!value) {
			errorMessage = 'Enter a mobile number, for example 98765 43210 or +91 98765 43210.';
			return;
		}
		pending = true;
		try {
			const { error } = await authClient.phoneNumber.sendOtp({ phoneNumber: value });
			if (error) {
				errorMessage = error.message ?? 'We could not send the code. Please try again.';
				return;
			}
			phone = value;
			step = 'code';
		} catch {
			errorMessage = 'We could not reach CareThread. Check your connection and try again.';
		} finally {
			pending = false;
		}
	}

	async function verifyCode(event: SubmitEvent) {
		event.preventDefault();
		errorMessage = '';
		if (!/^\d{6}$/.test(code)) {
			errorMessage = 'Enter the 6-digit code.';
			return;
		}
		pending = true;
		try {
			const { error } = await authClient.phoneNumber.verify({ phoneNumber: phone, code });
			if (error) {
				errorMessage = error.message ?? 'That code did not work. Please try again.';
				return;
			}
			await goto(data.next, { invalidateAll: true });
		} catch {
			errorMessage = 'We could not reach CareThread. Check your connection and try again.';
		} finally {
			pending = false;
		}
	}
</script>

<svelte:head><title>Sign in · CareThread</title></svelte:head>

<main
	class="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]"
>
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
	<a href="/" class="text-lg font-extrabold text-[var(--sc-primary)] no-underline">CareThread</a>
	<div class="rounded-2xl border border-[var(--sc-border)] bg-white p-5 shadow-xs">
		<h1 class="mb-1 text-xl font-bold">Sign in</h1>
		{#if step === 'phone'}
			<p class="mb-4 text-sm text-[var(--sc-muted)]">We will send a 6-digit code to your phone.</p>
			<form onsubmit={sendCode} class="space-y-4" novalidate>
				<label class="block">
					<span class="mb-1 block text-sm font-semibold">Mobile number</span>
					<input
						class="w-full rounded-lg border-slate-300 px-3 py-3"
						type="tel"
						name="phone"
						inputmode="tel"
						autocomplete="tel"
						placeholder="+91 98765 43210"
						required
						bind:value={phoneInput}
						aria-invalid={errorMessage ? 'true' : undefined}
						aria-describedby={errorMessage ? 'sign-in-error' : undefined}
					/>
				</label>
				<Button type="submit" size="lg" class="w-full" disabled={pending}>
					{pending ? 'Sending code…' : 'Send code'}
				</Button>
			</form>
		{:else}
			<p class="mb-4 text-sm text-[var(--sc-muted)]">Enter the code we sent to {phone}.</p>
			<form onsubmit={verifyCode} class="space-y-4" novalidate>
				<label class="block">
					<span class="mb-1 block text-sm font-semibold">6-digit code</span>
					<input
						class="w-full rounded-lg border-slate-300 px-3 py-3 tracking-[0.4em]"
						type="text"
						name="code"
						inputmode="numeric"
						autocomplete="one-time-code"
						maxlength="6"
						pattern="[0-9]{6}"
						required
						bind:value={code}
						aria-invalid={errorMessage ? 'true' : undefined}
						aria-describedby={errorMessage ? 'sign-in-error' : undefined}
					/>
				</label>
				<Button type="submit" size="lg" class="w-full" disabled={pending}>
					{pending ? 'Checking…' : 'Verify and continue'}
				</Button>
				<Button
					variant="ghost"
					class="w-full"
					disabled={pending}
					onclick={() => {
						step = 'phone';
						code = '';
						errorMessage = '';
					}}>Use a different number</Button
				>
			</form>
		{/if}
		{#if errorMessage}
			<p id="sign-in-error" role="alert" class="mt-4 text-sm font-semibold text-rose-700">
				{errorMessage}
			</p>
		{/if}
	</div>
	<p class="text-center text-xs text-[var(--sc-muted)]">
		Demo build: all patient data is synthetic. CareThread does not give medical advice.
	</p>
</main>
