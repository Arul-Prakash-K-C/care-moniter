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
		CalendarDays
	} from '@lucide/svelte';
	import type { Component } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { authClient } from '$lib/auth-client';
	import Modal from '$lib/components/ui/modal.svelte';
	import { t } from '$lib/i18n';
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
