import { isDemoMode } from '$lib/server/config/env';
import { getLang } from '$lib/i18n';

// Every page (landing, sign-in, /app, /s, /e) shows the demo banner when DEMO_MODE is on.
export const load = (event) => ({ demo: isDemoMode(), lang: getLang(event) });
