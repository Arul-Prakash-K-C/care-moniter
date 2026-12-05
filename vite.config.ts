import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [tailwindcss(), sveltekit()],
	server: { watch: { ignored: ['**/.data/**', '**/.vercel/**', '**/test-results/**'] } },
	ssr: { noExternal: ['@lucide/svelte'] },
	// Pre-bundle client deps at dev start: a dep discovered mid-session makes Vite re-optimise and
	// reload the page, which breaks hydration and aborts navigations (seen in the e2e runs).
	optimizeDeps: {
		include: [
			'better-auth/svelte',
			'better-auth/client/plugins',
			'@lucide/svelte',
			'zod',
			'svelte',
			'svelte/animate',
			'svelte/attachments',
			'svelte/easing',
			'svelte/events',
			'svelte/internal/client',
			'svelte/internal/disclose-version',
			'svelte/internal/flags/async',
			'svelte/internal/flags/legacy',
			'svelte/internal/flags/tracing',
			'svelte/legacy',
			'svelte/motion',
			'svelte/reactivity',
			'svelte/reactivity/window',
			'svelte/store',
			'svelte/transition'
		]
	},
	test: {
		environment: 'node',
		projects: [
			{ extends: true, test: { name: 'unit', include: ['tests/unit/**/*.test.ts'] } },
			{
				extends: true,
				// Each file builds its own in-memory PGlite database; migrating it takes a moment.
				test: {
					name: 'integration',
					include: ['tests/integration/**/*.test.ts'],
					testTimeout: 30_000,
					hookTimeout: 60_000
				}
			}
		]
	}
});
