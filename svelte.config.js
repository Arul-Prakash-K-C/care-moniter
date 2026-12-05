import adapter from '@sveltejs/adapter-vercel';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

// Vite's hot reload is the only thing that opens WebSockets, so production allows same-origin only.
const allowDevSockets = process.env.NODE_ENV !== 'production';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	preprocess: vitePreprocess(),
	compilerOptions: {
		runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true)
	},
	kit: {
		adapter: adapter({ regions: ['bom1'] }),
		csp: {
			mode: 'nonce',
			directives: {
				'default-src': ['self'],
				'object-src': ['none'],
				'base-uri': ['self'],
				'form-action': ['self'],
				'frame-ancestors': ['none'],
				'script-src': ['self'],
				'worker-src': ['self', 'blob:'],
				'style-src': ['self', 'unsafe-inline', 'https://fonts.googleapis.com'],
				'font-src': ['self', 'https://fonts.gstatic.com', 'data:'],
				'connect-src': allowDevSockets ? ['self', 'ws:', 'wss:'] : ['self'],
				'img-src': ['self', 'data:', 'blob:'],
				'media-src': ['self', 'blob:']
			}
		}
	}
};

export default config;
