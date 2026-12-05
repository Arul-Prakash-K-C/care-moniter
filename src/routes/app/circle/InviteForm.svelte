<script lang="ts">
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';
	import { MessageCircle } from '@lucide/svelte';
	import Button from '$lib/components/ui/button.svelte';
	import { t, type Lang } from '$lib/i18n';
	import { circle } from '$lib/i18n/circle';

	// Used by /app/onboarding (step 4) and /app/circle. Both pages expose `?/invite`.
	let { lang }: { lang: Lang } = $props();
	const tr = (key: keyof typeof circle) => t(circle, key, lang);

	let pending = $state(false);
	let errorMessage = $state('');
	let whatsApp = $state('');

	const submit: SubmitFunction = () => {
		pending = true;
		errorMessage = '';
		whatsApp = '';
		return async ({ result, update }) => {
			pending = false;
			if (result.type === 'failure') {
				errorMessage = String(result.data?.message ?? tr('genericError'));
				return;
			}
			if (result.type === 'error') {
				errorMessage = tr('genericError');
				return;
			}
			if (result.type === 'success') whatsApp = String(result.data?.whatsApp ?? '');
			await update();
		};
	};
</script>

<form method="POST" action="?/invite" use:enhance={submit} class="space-y-3" novalidate>
	<p class="text-sm text-[var(--sc-muted)]">{tr('inviteHelp')}</p>
	<label class="block">
		<span class="mb-1 block text-sm font-semibold">{tr('invitePhone')}</span>
		<input
			class="w-full rounded-lg border-slate-300 px-3 py-3 text-base"
			type="tel"
			name="phone"
			inputmode="tel"
			autocomplete="off"
			placeholder="+91 98765 43210"
			required
			aria-invalid={errorMessage ? 'true' : undefined}
			aria-describedby={errorMessage ? 'invite-error' : undefined}
		/>
	</label>
	<Button type="submit" size="lg" class="w-full sm:w-auto" disabled={pending}>
		{pending ? tr('inviting') : tr('invite')}
	</Button>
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
</form>
