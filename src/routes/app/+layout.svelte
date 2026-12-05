<script lang="ts">
	import {
		Activity,
		ClipboardCheck,
		CreditCard,
		Ellipsis,
		FileText,
		FlaskConical,
		HeartPulse,
		House,
		LogOut,
		Pill,
		Settings,
		Share2,
		ShieldCheck,
		Siren,
		Upload,
		Users,
		ChartColumn,
		CalendarDays,
		Check,
		Plus
	} from '@lucide/svelte';
	import type { Component } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { authClient } from '$lib/auth-client';
	import Modal from '$lib/components/ui/modal.svelte';
	import { t } from '$lib/i18n';
	import { circle } from '$lib/i18n/circle';
	import { common } from '$lib/i18n/common';

	let { data, children } = $props();

	type NavKey = keyof typeof common;
	type NavItem = { href: string; key: NavKey; icon: Component<{ size?: number }> };

	const primary: NavItem[] = [
		{ href: '/app', key: 'home', icon: House },
		{ href: '/app/documents', key: 'records', icon: FileText },
		{ href: '/app/brief', key: 'brief', icon: Siren },
		{ href: '/app/share', key: 'share', icon: Share2 }
	];
	const secondary: NavItem[] = [
		{ href: '/app/timeline', key: 'timeline', icon: CalendarDays },
		{ href: '/app/medicines', key: 'medicines', icon: Pill },
		{ href: '/app/labs', key: 'labs', icon: FlaskConical },
		{ href: '/app/conditions', key: 'conditions', icon: HeartPulse },
		{ href: '/app/review', key: 'review', icon: ClipboardCheck },
		{ href: '/app/upload', key: 'upload', icon: Upload },
		{ href: '/app/emergency-card', key: 'emergencyCard', icon: CreditCard },
		{ href: '/app/circle', key: 'circle', icon: Users },
		{ href: '/app/consent', key: 'consent', icon: ShieldCheck },
		{ href: '/app/metrics', key: 'metrics', icon: ChartColumn },
		{ href: '/app/settings', key: 'settings', icon: Settings }
	];

	let moreOpen = $state(false);
	let signingOut = $state(false);
	const label = (key: NavKey) => t(common, key, data.lang);
	const roleLabel = (role: string) =>
		t(circle, role === 'owner' ? 'roleOwner' : 'roleContributor', data.lang);
	const currentPatient = $derived(data.circles.find((item) => item.id === data.circleId));
	const hasCircle = $derived(Boolean(data.circleId));

	function isActive(href: string) {
		const path = page.url.pathname;
		return href === '/app' ? path === '/app' : path === href || path.startsWith(`${href}/`);
	}
	const moreActive = $derived(secondary.some((item) => isActive(item.href)));

	async function signOut() {
		signingOut = true;
		try {
			await authClient.signOut();
		} finally {
			signingOut = false;
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- static same-app path.
			await goto('/', { invalidateAll: true });
		}
	}
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- every href here is a same-app path built in code. -->

{#snippet navLink(item: NavItem, onclick?: () => void)}
	{@const active = isActive(item.href)}
	<a
		href={item.href}
		{onclick}
		aria-current={active ? 'page' : undefined}
		class="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-semibold no-underline {active
			? 'bg-teal-50 text-[var(--sc-primary)]'
			: 'text-slate-700 hover:bg-slate-100'}"
	>
		<item.icon size={18} />
		{label(item.key)}
	</a>
{/snippet}

{#snippet patientSwitcher(close?: () => void)}
	<section
		class="mb-3 flex flex-col gap-1 border-b border-[var(--sc-border)] pb-3"
		aria-label={label('switchPatient')}
		data-testid="patient-switcher"
	>
		{#if data.circles.length > 1}
			<h2 class="px-3 text-xs font-semibold tracking-wide text-[var(--sc-muted)] uppercase">
				{label('patient')}
			</h2>
			<ul class="flex flex-col gap-1">
				{#each data.circles as item (item.id)}
					{@const role = roleLabel(item.role)}
					<li>
						{#if item.id === data.circleId}
							<p
								aria-current="true"
								class="flex min-h-11 items-center gap-3 rounded-lg bg-teal-50 px-3 text-sm font-semibold text-[var(--sc-primary)]"
							>
								<Check size={18} aria-hidden="true" />
								<span class="min-w-0 flex-1">
									<span class="block truncate">{item.patientName}</span>
									<span class="block text-xs font-medium text-[var(--sc-muted)]"
										>{role} · {label('currentPatient')}</span
									>
								</span>
							</p>
						{:else}
							<!-- Plain POST: the server checks membership, sets the cookie and reloads /app. -->
							<form method="POST" action="/app/switch">
								<input type="hidden" name="circleId" value={item.id} />
								<button
									type="submit"
									class="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-left text-sm font-semibold text-slate-700 hover:bg-slate-100"
								>
									<span class="w-[18px]" aria-hidden="true"></span>
									<span class="min-w-0 flex-1">
										<span class="block truncate"
											><span class="sr-only"
												>{label('switchPatient')}:
											</span>{item.patientName}</span
										>
										<span class="block text-xs font-medium text-[var(--sc-muted)]">{role}</span>
									</span>
								</button>
							</form>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
		<!-- Anyone signed in may start a circle for another person; they own that one only. -->
		<a
			href="/app/onboarding?new=1"
			onclick={close}
			class="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-semibold text-slate-700 no-underline hover:bg-slate-100"
		>
			<Plus size={18} aria-hidden="true" />{label('addPatient')}
		</a>
	</section>
{/snippet}

<div class="min-h-dvh lg:flex">
	{#if hasCircle}
		<aside
			class="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-1 overflow-y-auto border-r border-[var(--sc-border)] bg-white p-4 lg:flex"
			aria-label="Main"
		>
			<a
				href="/app"
				class="mb-4 flex items-center gap-2 px-3 text-lg font-extrabold text-[var(--sc-primary)] no-underline"
			>
				<Activity size={20} aria-hidden="true" />CareThread
			</a>
			{@render patientSwitcher()}
			<nav class="flex flex-col gap-1">
				{#each [...primary, ...secondary] as item (item.href)}{@render navLink(item)}{/each}
			</nav>
			<button
				type="button"
				onclick={signOut}
				disabled={signingOut}
				class="mt-auto flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
			>
				<LogOut size={18} />{label('signOut')}
			</button>
		</aside>
	{/if}

	<main
		class="mx-auto w-full max-w-6xl flex-1 px-4 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 lg:px-8 lg:pt-8 {hasCircle
			? 'pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-8'
			: 'pb-8'}"
	>
		{#if data.circles.length > 1 && currentPatient}
			<!-- Phones: which patient is open, and a way to the switcher (in the More sheet). -->
			<div
				class="mb-3 flex items-center gap-2 rounded-lg border border-[var(--sc-border)] bg-white px-3 py-1.5 text-sm lg:hidden"
			>
				<span class="min-w-0 flex-1 truncate"
					><span class="text-[var(--sc-muted)]">{label('patient')}:</span>
					<strong>{currentPatient.patientName}</strong></span
				>
				<button
					type="button"
					onclick={() => (moreOpen = true)}
					aria-haspopup="dialog"
					class="min-h-11 cursor-pointer rounded-lg px-2 font-semibold text-[var(--sc-primary)] hover:bg-slate-100"
				>
					{label('switchPatient')}
				</button>
			</div>
		{/if}
		{@render children()}
	</main>

	{#if hasCircle}
		<nav
			class="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-[var(--sc-border)] bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
			aria-label="Main"
		>
			{#each primary as item (item.href)}
				{@const active = isActive(item.href)}
				<a
					href={item.href}
					aria-current={active ? 'page' : undefined}
					class="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold no-underline {active
						? 'text-[var(--sc-primary)]'
						: 'text-slate-600'}"
				>
					<item.icon size={22} />
					{label(item.key)}
				</a>
			{/each}
			<button
				type="button"
				onclick={() => (moreOpen = true)}
				aria-haspopup="dialog"
				aria-expanded={moreOpen}
				class="flex min-h-14 cursor-pointer flex-col items-center justify-center gap-0.5 text-[11px] font-semibold {moreActive
					? 'text-[var(--sc-primary)]'
					: 'text-slate-600'}"
			>
				<Ellipsis size={22} />
				{label('more')}
			</button>
		</nav>

		<Modal bind:open={moreOpen} title={label('more')}>
			{@render patientSwitcher(() => (moreOpen = false))}
			<nav class="flex flex-col gap-1" aria-label={label('more')}>
				{#each secondary as item (item.href)}{@render navLink(
						item,
						() => (moreOpen = false)
					)}{/each}
				<button
					type="button"
					onclick={signOut}
					disabled={signingOut}
					class="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
				>
					<LogOut size={18} />{label('signOut')}
				</button>
			</nav>
		</Modal>
	{/if}
</div>
