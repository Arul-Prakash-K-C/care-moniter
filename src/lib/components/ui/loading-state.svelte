<script lang="ts">
	let { label = 'Loading…', class: className = '' }: { label?: string; class?: string } = $props();
</script>

<div class="px-6 py-12 text-center {className}" role="status" aria-live="polite">
	<div
		class="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-teal-600"
		aria-hidden="true"
	></div>
	<p class="text-xs text-slate-500">{label}</p>
</div>
