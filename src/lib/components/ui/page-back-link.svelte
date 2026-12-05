<script lang="ts">
	import { ArrowLeft } from '@lucide/svelte';

	/** A same-app path such as `/app/documents`. */
	let { href, label = 'Back' }: { href: string; label?: string } = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- every href here is a same-app path built in code. -->

<a
	{href}
	class="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--sc-primary)] no-underline hover:underline"
>
	<ArrowLeft size={16} aria-hidden="true" />
	{label}
</a>
