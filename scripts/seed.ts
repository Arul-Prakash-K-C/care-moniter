import { createServer } from 'vite';

// `npm run db:seed [-- --reset-demo] [-- --skip=<key>,<key>]`: the two-patient demo family
// (docs/DEMO_DATA.md). `--reset-demo` first deletes the circles owned by the demo phones
// (+919000000001..05) with their stored objects; without it an existing demo family is left as
// it is. Works against PGlite + local disk or, from an operator's laptop, Postgres + S3
// (DATABASE_URL and STORAGE_* in the environment); NODE_ENV=production is refused.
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
// No WhatsApp or email from the seed: its alerts (note back, card view) stay in-app.
for (const name of ['RESEND_API_KEY', 'EMAIL_FROM', 'META_WHATSAPP_ACCESS_TOKEN'])
	process.env[name] = '';
const resetDemo = process.argv.includes('--reset-demo');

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
	console.log(await seedDemoCircle({ skip, resetDemo }));
} catch (error) {
	console.error(error instanceof Error ? error.message : 'Seed failed.');
	exitCode = 1;
} finally {
	await vite.close();
}
process.exit(exitCode);
