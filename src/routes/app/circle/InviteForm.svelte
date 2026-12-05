<script lang="ts">
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';
	import { Mail, MessageCircle } from '@lucide/svelte';
	import Button from '$lib/components/ui/button.svelte';
	import { t, type Lang } from '$lib/i18n';
	import { circle } from '$lib/i18n/circle';
	import { toE164 } from '$lib/safe-next';
	import Reverify from '../settings/Reverify.svelte';

	// Used by /app/onboarding (step 4) and /app/circle. Both pages expose `?/invite`, which needs
	// a recent OTP sign-in; when it is older the re-verify step shows here and the owner retries.
	let { lang, phone, email }: { lang: Lang; phone: string | null; email: string | null } = $props();
	const tr = (key: keyof typeof circle) => t(circle, key, lang);

	let channel = $state<'phone' | 'email'>('phone');
	let pending = $state(false);
	let errorMessage = $state('');
	let whatsApp = $state('');
	let mail = $state('');
	let reverify = $state(false);
	let notice = $state('');

	const submit: SubmitFunction = ({ formData, cancel }) => {
		const typed = formData.get('phone');
		if (typeof typed === 'string' && !toE164(typed)) {
			errorMessage = tr('phoneInvalid');
			cancel();
			return;
		}
		pending = true;
		errorMessage = '';
		whatsApp = '';
		mail = '';
		notice = '';
		return async ({ result, update }) => {
			pending = false;
			if (result.type === 'failure') {
				if (result.data?.reverify && (phone || email)) reverify = true;
				else errorMessage = String(result.data?.message ?? tr('genericError'));
				return;
			}
			if (result.type === 'error') {
				errorMessage = tr('genericError');
				return;
			}
			if (result.type === 'success') {
				whatsApp = String(result.data?.whatsApp ?? '');
				mail = String(result.data?.mail ?? '');
			}
			await update();
		};
	};
</script>

<form method="POST" action="?/invite" use:enhance={submit} class="space-y-3" novalidate>
	<p class="text-sm text-[var(--sc-muted)]">{tr('inviteHelp')}</p>
	<fieldset class="flex gap-2">
		<legend class="sr-only">{tr('inviteBy')}</legend>
		{#each [['phone', tr('inviteByPhone')], ['email', tr('inviteByEmail')]] as [value, label] (value)}
			<label
				class="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-semibold has-[:checked]:border-[var(--sc-primary)] has-[:checked]:bg-teal-50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--sc-primary)]"
			>
				<input
					type="radio"
					class="sr-only"
					value={value as 'phone' | 'email'}
					bind:group={channel}
					onchange={() => (errorMessage = '')}
				/>
				{label}
			</label>
		{/each}
	</fieldset>
	<label class="block">
		{#if channel === 'phone'}
			<span class="mb-1 block text-sm font-semibold">{tr('invitePhone')}</span>
			<input
				class="w-full rounded-lg border-slate-300 px-3 py-3 text-base"
				type="tel"
				name="phone"
				inputmode="numeric"
				autocomplete="off"
				placeholder="+91 98765 43210"
				required
				aria-invalid={errorMessage ? 'true' : undefined}
				aria-describedby={errorMessage ? 'invite-error' : undefined}
			/>
		{:else}
			<span class="mb-1 block text-sm font-semibold">{tr('inviteEmail')}</span>
			<input
				class="w-full rounded-lg border-slate-300 px-3 py-3 text-base"
				type="email"
				name="email"
				inputmode="email"
				autocomplete="off"
				placeholder="name@example.com"
				required
				aria-invalid={errorMessage ? 'true' : undefined}
				aria-describedby={errorMessage ? 'invite-error' : undefined}
			/>
		{/if}
	</label>
	<Button type="submit" size="lg" class="w-full sm:w-auto" disabled={pending || reverify}>
		{pending ? tr('inviting') : tr('invite')}
	</Button>
	{#if notice}
		<p role="status" class="text-sm font-semibold text-teal-800">{notice}</p>
	{/if}
	{#if errorMessage}
		<p id="invite-error" role="alert" class="text-sm font-semibold text-rose-700">{errorMessage}</p>
	{/if}
	{#if whatsApp}
		<div role="status" class="space-y-2 rounded-lg bg-teal-50 p-3 text-sm text-teal-900">
			<p>{tr('invited')}</p>
			<Button variant="secondary" href={whatsApp} target="_blank" rel="noopener noreferrer">
				<MessageCircle size={16} />
				{tr('sendWhatsApp')}
			</Button>
		</div>
	{/if}
	{#if mail}
		<div role="status" class="space-y-2 rounded-lg bg-teal-50 p-3 text-sm text-teal-900">
			<p>{tr('invitedEmail')}</p>
			<Button variant="secondary" href={mail}>
				<Mail size={16} />
				{tr('sendEmail')}
			</Button>
		</div>
	{/if}
</form>
<!-- Outside the invite form: Reverify has its own form, and forms cannot nest. -->
{#if reverify}
	<div class="mt-3">
		<Reverify
			{lang}
			{phone}
			{email}
			onverified={() => {
				reverify = false;
				notice = tr('verified');
			}}
		/>
	</div>
{/if}
