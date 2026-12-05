import { createServer } from 'vite';

// `npm run db:seed [-- --skip=<key>,<key>]`: the demo circle (MASTER_PROMPT section 13).
// The seed reuses the app's own services ($lib aliases, $env), so it runs inside a Vite SSR
// module loader rather than plain tsx. Stop the dev server first: PGlite on disk allows one
// process at a time.

if (process.env.NODE_ENV === 'production') {
	console.error('Refusing to seed: NODE_ENV is production.');
	process.exit(1);
}
// The seed ingests documents through the demo fallback only (seed facts, no AI calls), whatever
// .env says. Process env wins over .env when SvelteKit loads $env/dynamic/private.
process.env.DOCUMENT_INTELLIGENCE_PROVIDER = 'unavailable';
process.env.DEMO_MODE = 'true';

const skip = (process.argv.find((arg) => arg.startsWith('--skip='))?.slice(7) ?? '')
	.split(',')
	.map((key) => key.trim())
	.filter(Boolean);

const vite = await createServer({
	server: { middlewareMode: true, hmr: false, watch: null },
	appType: 'custom',
	logLevel: 'error'
});
let exitCode = 0;
try {
	const { seedDemoCircle } = (await vite.ssrLoadModule(
		'/scripts/seed-demo.ts'
	)) as typeof import('./seed-demo');
	console.log(await seedDemoCircle({ skip }));
} catch (error) {
	console.error(error instanceof Error ? error.message : 'Seed failed.');
	exitCode = 1;
} finally {
	await vite.close();
}
process.exit(exitCode);
