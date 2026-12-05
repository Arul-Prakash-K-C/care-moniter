<script lang="ts">
	import { X } from '@lucide/svelte';
	import { tick, type Snippet } from 'svelte';

	let {
		open = $bindable(false),
		title,
		kicker,
		size = 'md',
		dismissible = true,
		onclose,
		icon,
		children,
		footer
	}: {
		open?: boolean;
		title: string;
		/** Small uppercase label above the title. */
		kicker?: string;
		/** xl suits wide content, e.g. a page image beside its facts. */
		size?: 'sm' | 'md' | 'lg' | 'xl';
		/** When false, Escape and backdrop clicks do not close the dialog (e.g. while saving). */
		dismissible?: boolean;
		onclose?: () => void;
		/** Optional icon shown in the header's tinted square. */
		icon?: Snippet;
		children?: Snippet;
		footer?: Snippet;
	} = $props();

	const uid = $props.id();
	const titleId = `modal-title-${uid}`;
	const widths = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-2xl', xl: 'max-w-5xl' } as const;

	let panel = $state<HTMLDivElement>();
	let returnFocusTo: HTMLElement | null = null;

	function close() {
		if (!dismissible) return;
		open = false;
		onclose?.();
	}

	// Only elements that are actually rendered can take focus (a display:none file input cannot).
	function focusable() {
		return panel
			? Array.from(
					panel.querySelectorAll<HTMLElement>(
						'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
					)
				).filter((el) => el.getClientRects().length > 0)
			: [];
	}

	// Window-level so Escape and the Tab trap work even if focus has not reached the dialog yet.
	function onwindowkeydown(event: KeyboardEvent) {
		if (!open) return;
		if (event.key === 'Escape') {
			event.stopPropagation();
			close();
			return;
		}
		if (event.key !== 'Tab') return;
		const items = focusable();
		if (items.length === 0) {
			event.preventDefault();
			panel?.focus();
			return;
		}
		const first = items[0];
		const last = items[items.length - 1];
		const active = document.activeElement;
		const inside = !!panel && !!active && panel.contains(active);
		if (!inside) {
			event.preventDefault();
			first.focus();
		} else if (event.shiftKey && active === first) {
			event.preventDefault();
			last.focus();
		} else if (!event.shiftKey && active === last) {
			event.preventDefault();
			first.focus();
		}
	}

	$effect(() => {
		if (!open) return;
		returnFocusTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		const previousOverflow = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		void tick().then(() => (focusable()[1] ?? focusable()[0] ?? panel)?.focus());
		return () => {
			document.body.style.overflow = previousOverflow;
			returnFocusTo?.focus();
		};
	});
</script>

<svelte:window onkeydown={onwindowkeydown} />

{#if open}
	<div
		role="presentation"
		class="modal-root fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-xs sm:items-center sm:p-4"
		onclick={(e) => e.target === e.currentTarget && close()}
	>
		<div
			bind:this={panel}
			class="w-full border border-slate-200 bg-white shadow-2xl {widths[
				size
			]} flex max-h-[calc(100dvh-1rem)] flex-col overflow-hidden rounded-t-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-2xl"
			role="dialog"
			aria-modal="true"
			aria-labelledby={titleId}
			tabindex="-1"
		>
			<div
				class="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-4 sm:px-6"
			>
				<div class="flex min-w-0 items-center gap-2">
					{#if icon}
						<div class="shrink-0 rounded-lg border border-teal-200/60 bg-teal-50 p-2 text-teal-700">
							{@render icon()}
						</div>
					{/if}
					<div class="min-w-0">
						{#if kicker}
							<span class="text-[11px] font-bold tracking-wider text-teal-700 uppercase"
								>{kicker}</span
							>
						{/if}
						<h2 id={titleId} class="text-base font-bold break-words text-slate-900">{title}</h2>
					</div>
				</div>
				{#if dismissible}
					<button
						type="button"
						class="print-hidden -mr-1 shrink-0 cursor-pointer rounded-lg p-2 text-slate-400 transition hover:bg-slate-200/60 hover:text-slate-700"
						onclick={close}
						aria-label="Close dialog"
					>
						<X size={18} />
					</button>
				{/if}
			</div>
			<div class="min-h-0 overflow-y-auto p-4 sm:p-6">
				{#if children}{@render children()}{/if}
			</div>
			{#if footer}
				<div
					class="print-hidden flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 sm:px-6"
				>
					{@render footer()}
				</div>
			{/if}
		</div>
	</div>
{/if}
