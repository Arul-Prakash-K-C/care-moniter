<script lang="ts">
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';
	import Button from '$lib/components/ui/button.svelte';
	import Card from '$lib/components/ui/card.svelte';
	import Modal from '$lib/components/ui/modal.svelte';
	import PageContainer from '$lib/components/ui/page-container.svelte';
	import PageHeader from '$lib/components/ui/page-header.svelte';
	import { t } from '$lib/i18n';
	import { circle } from '$lib/i18n/circle';
	import Reverify from '../settings/Reverify.svelte';
	import InviteForm from './InviteForm.svelte';

	let { data } = $props();
	const tr = (key: keyof typeof circle) => t(circle, key, data.lang);
	const formatDate = (value: Date | string) =>
		new Date(value).toLocaleDateString(data.lang === 'ta' ? 'ta-IN' : 'en-IN', {
			day: 'numeric',
			month: 'short',
			year: 'numeric'
		});

	type Member = (typeof data.members)[number];
	let removing = $state<Member | null>(null);
	let modalOpen = $state(false);
	let pending = $state(false);
	let errorMessage = $state('');
	// Removing needs a recent OTP sign-in; the re-verify step shows in the modal, then retry.
	let reverify = $state(false);
	let notice = $state('');

	function askRemove(member: Member) {
		removing = member;
		errorMessage = '';
		notice = '';
		modalOpen = true;
	}

	const remove: SubmitFunction = () => {
		pending = true;
		errorMessage = '';
		notice = '';
		return async ({ result, update }) => {
			pending = false;
			if (result.type === 'failure') {
				if (result.data?.reverify && (data.user.phone || data.user.email)) reverify = true;
				else errorMessage = String(result.data?.message ?? tr('genericError'));
				return;
			}
			if (result.type === 'error') {
				errorMessage = tr('genericError');
				return;
			}
			modalOpen = false;
			await update();
		};
	};
</script>

<svelte:head><title>{tr('circleTitle')} · CareThread</title></svelte:head>

<PageContainer>
	<PageHeader title={tr('circleTitle')} />
	<div class="grid gap-6 lg:grid-cols-2">
		<Card>
			<h2 class="mb-3 text-base font-bold">{tr('members')}</h2>
			<ul class="divide-y divide-[var(--sc-border)]">
				{#each data.members as member (member.id)}
					<li class="flex flex-wrap items-center justify-between gap-3 py-3">
						<div class="min-w-0">
							<p class="font-semibold">
								{member.role === 'owner' ? tr('roleOwner') : tr('roleContributor')}
								{#if member.userId === data.me}
									<span class="text-sm font-normal text-[var(--sc-muted)]">({tr('you')})</span>
								{/if}
							</p>
							<p class="text-sm text-[var(--sc-muted)]">
								{#if member.status === 'invited'}
									{tr('pendingInvite')} · {tr('invitedOn').replace(
										'{date}',
										formatDate(member.createdAt)
									)}
								{:else}
									{member.phoneMasked ?? member.emailMasked ?? ''}
								{/if}
							</p>
						</div>
						{#if data.canManage && member.role !== 'owner'}
							<Button variant="secondary" onclick={() => askRemove(member)}>
								{member.status === 'invited' ? tr('cancelInvite') : tr('remove')}
							</Button>
						{/if}
					</li>
				{/each}
			</ul>
		</Card>
		<Card>
			<h2 class="mb-3 text-base font-bold">{tr('inviteTitle')}</h2>
			{#if data.canManage}
				<InviteForm lang={data.lang} phone={data.user.phone} email={data.user.email} />
			{:else}
				<p class="text-sm text-[var(--sc-muted)]">{tr('ownerOnlyMembers')}</p>
			{/if}
		</Card>
	</div>
</PageContainer>

<Modal
	bind:open={modalOpen}
	dismissible={!pending}
	title={removing?.status === 'invited' ? tr('cancelInvite') : tr('remove')}
>
	<p class="text-sm">{tr('removeConfirm')}</p>
	{#if reverify}
		<div class="mt-3">
			<Reverify
				lang={data.lang}
				phone={data.user.phone}
				email={data.user.email}
				onverified={() => {
					reverify = false;
					notice = tr('verified');
				}}
			/>
		</div>
	{/if}
	{#if notice}
		<p role="status" class="mt-3 text-sm font-semibold text-teal-800">{notice}</p>
	{/if}
	{#if errorMessage}
		<p role="alert" class="mt-3 text-sm font-semibold text-rose-700">{errorMessage}</p>
	{/if}
	{#snippet footer()}
		<Button variant="secondary" disabled={pending} onclick={() => (modalOpen = false)}
			>{tr('cancel')}</Button
		>
		<form method="POST" action="?/remove" use:enhance={remove}>
			<input type="hidden" name="memberId" value={removing?.id ?? ''} />
			<Button type="submit" variant="danger" disabled={pending || reverify}>
				{pending
					? tr('removing')
					: removing?.status === 'invited'
						? tr('cancelInvite')
						: tr('remove')}
			</Button>
		</form>
	{/snippet}
</Modal>
