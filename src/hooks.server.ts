import type { Handle, HandleServerError } from '@sveltejs/kit';
import { building, dev } from '$app/environment';
import { svelteKitHandler } from 'better-auth/svelte-kit';
import { getAuth, realEmail } from '$lib/server/auth';
import { CIRCLE_COOKIE } from '$lib/server/care/access';
import { AppError } from '$lib/server/errors';
import { safeLog } from '$lib/server/logging';
import { requestContextStorage } from '$lib/server/request-context';

function addSecurityHeaders(response: Response, requestId: string, pathname: string) {
	// CSP (with nonces) comes from kit.csp in svelte.config.js; these cover everything else.
	response.headers.set('x-request-id', requestId);
	response.headers.set('x-content-type-options', 'nosniff');
	response.headers.set('x-frame-options', 'DENY');
	// The microphone is needed for voice notes on the brief page; camera capture uses the file input.
	response.headers.set('permissions-policy', 'camera=(), microphone=(self), geolocation=()');
	const tokenPage = pathname.startsWith('/s/') || pathname.startsWith('/e/');
	// Token links must never leak through Referer or appear in search results.
	response.headers.set(
		'referrer-policy',
		tokenPage ? 'no-referrer' : 'strict-origin-when-cross-origin'
	);
	if (tokenPage) {
		response.headers.set('x-robots-tag', 'noindex, nofollow');
		response.headers.set('cache-control', 'no-store');
	}
	// Browsers ignore HSTS over plain http, but it would pin localhost to https for a year.
	if (!dev)
		response.headers.set('strict-transport-security', 'max-age=63072000; includeSubDomains');
	return response;
}

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.requestId = crypto.randomUUID();
	event.locals.user = null;
	event.locals.session = null;
	event.locals.selectedCircle = event.cookies.get(CIRCLE_COOKIE) ?? null;
	const { pathname } = event.url;

	return requestContextStorage.run(new Map(), async () => {
		if (building) return resolve(event);
		const auth = getAuth();
		const result = await auth.api.getSession({ headers: event.request.headers });
		if (result) {
			const phone = (result.user as { phoneNumber?: string | null }).phoneNumber ?? null;
			event.locals.user = { id: result.user.id, phone, email: realEmail(result.user.email) };
			event.locals.session = {
				id: result.session.id,
				createdAt: new Date(result.session.createdAt),
				expiresAt: new Date(result.session.expiresAt)
			};
		}

		if ((pathname === '/app' || pathname.startsWith('/app/')) && !event.locals.user) {
			const next = pathname + event.url.search;
			const location = `/sign-in?next=${encodeURIComponent(next)}`;
			return addSecurityHeaders(
				new Response(null, { status: 303, headers: { location } }),
				event.locals.requestId,
				pathname
			);
		}

		const response = await svelteKitHandler({ event, resolve, auth, building });
		return addSecurityHeaders(response, event.locals.requestId, pathname);
	});
};

export const handleError: HandleServerError = ({ error, event, status, message }) => {
	const errorMessage =
		error instanceof AppError
			? error.safeMessage
			: status >= 500
				? 'An unexpected error occurred.'
				: message;
	if (status >= 500 && !(error instanceof AppError)) {
		safeLog('error', 'Unhandled server error', {
			requestId: event.locals.requestId,
			eventType: 'server_error',
			routeId: event.route.id,
			method: event.request.method,
			errorName: error instanceof Error ? error.name : typeof error
		});
		if (dev) console.error(error);
		// Config errors name variables only, never values: log them so a broken deploy says what is missing.
		else if (error instanceof Error && error.message.startsWith('Invalid server configuration'))
			console.error(error.message);
	}
	return { message: errorMessage, requestId: event.locals.requestId };
};
