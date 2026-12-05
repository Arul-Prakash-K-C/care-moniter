import { defineConfig, devices } from '@playwright/test';

// E2E_PORT lets a second checkout or session run the suite beside a server already on 4173.
const port = Number(process.env.E2E_PORT ?? 4173);

export default defineConfig({
	testDir: 'tests/e2e',
	testMatch: '**/*.spec.ts',
	fullyParallel: false,
	workers: 1,
	// The dev server compiles each route on first visit, which can take longer than 5 s.
	expect: { timeout: 15_000 },
	timeout: 60_000,
	reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
	use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
	projects: [
		{
			name: 'phone',
			use: {
				...devices['Desktop Chrome'],
				viewport: { width: 390, height: 844 },
				isMobile: true,
				hasTouch: true
			}
		},
		{
			name: 'laptop',
			use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 } }
		}
	],
	webServer: {
		// Dev server, not `vite preview`: preview runs with NODE_ENV=production, where env
		// validation (correctly) refuses PGlite, local storage and DEMO_MODE.
		// A fresh database per run, seeded with the demo circle minus the discharge summary, which
		// the demo path uploads itself.
		command: [
			`node -e "require('node:fs').rmSync('.data/e2e-db-${port}',{recursive:true,force:true})"`,
			'npm run db:migrate',
			'npm run db:seed -- --skip=hospital-a-discharge-summary-2025-03',
			`npx vite dev --port ${port} --strictPort`
		].join(' && '),
		env: {
			DATABASE_URL: `pglite:./.data/e2e-db-${port}`,
			DEMO_MODE: 'true',
			// Demo fallback only: no live AI or speech calls from tests, whatever .env holds.
			DOCUMENT_INTELLIGENCE_PROVIDER: 'unavailable',
			GEMINI_API_KEY: '',
			SARVAM_API_KEY: '',
			PROCESS_INLINE: 'true',
			BETTER_AUTH_SECRET: 'e2e-only-secret-e2e-only-secret-0123456789',
			BETTER_AUTH_URL: `http://localhost:${port}`,
			PUBLIC_APP_URL: `http://localhost:${port}`,
			STORAGE_BUCKET: ''
		},
		port,
		// Never reuse: the tests need this run's fresh, seeded database. A dev server already on the
		// port (another session's) shares state and makes results meaningless, so fail fast instead.
		reuseExistingServer: false,
		timeout: 300_000
	}
});
