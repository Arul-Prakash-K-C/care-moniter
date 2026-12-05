import type { RequestEvent } from '@sveltejs/kit';

type FakeEventOptions = {
	/** Signed-in user; omit for a signed-out request. */
	user?: { id: string; phone?: string | null; email?: string | null };
	/** Session `createdAt` (time of the last OTP check). Defaults to now. */
	sessionCreatedAt?: Date;
	cookies?: Record<string, string>;
	params?: Record<string, string>;
	url?: string;
	formData?: Record<string, string | Blob> | FormData;
	method?: string;
	headers?: Record<string, string>;
	routeId?: string;
};

/**
 * A minimal SvelteKit RequestEvent for calling load functions, form actions, endpoints and
 * access helpers directly in integration tests. `cookies.set/delete` mutate the jar, so a share
 * cookie set by one call is visible to the next call with the same event.
 */
export function fakeEvent(options: FakeEventOptions = {}) {
	const jar = new Map(Object.entries(options.cookies ?? {}));
	const url = new URL(options.url ?? 'http://localhost/', 'http://localhost');
	let body: FormData | undefined;
	if (options.formData instanceof FormData) body = options.formData;
	else if (options.formData) {
		body = new FormData();
		for (const [key, value] of Object.entries(options.formData)) body.append(key, value);
	}
	const method = options.method ?? (body ? 'POST' : 'GET');
	const request = new Request(url, { method, body, headers: options.headers });
	const now = options.sessionCreatedAt ?? new Date();

	const event = {
		url,
		request,
		params: options.params ?? {},
		route: { id: options.routeId ?? null },
		locals: {
			requestId: 'test-request',
			user: options.user
				? {
						id: options.user.id,
						phone: options.user.phone ?? null,
						email: options.user.email ?? null
					}
				: null,
			session: options.user
				? { id: 'test-session', createdAt: now, expiresAt: new Date(now.getTime() + 864e5) }
				: null,
			// As hooks.server.ts does: the `circle` cookie at the start of the request.
			selectedCircle: options.cookies?.circle ?? null
		},
		cookies: {
			get: (name: string) => jar.get(name),
			getAll: () => [...jar].map(([name, value]) => ({ name, value })),
			set: (name: string, value: string) => void jar.set(name, value),
			delete: (name: string) => void jar.delete(name),
			serialize: (name: string, value: string) => `${name}=${value}`
		},
		getClientAddress: () => '127.0.0.1',
		setHeaders: () => {},
		fetch,
		isDataRequest: false,
		isSubRequest: false,
		isRemoteRequest: false,
		platform: undefined,
		tracing: { enabled: false, root: undefined, current: undefined }
	};
	return Object.assign(event as unknown as RequestEvent, { cookieJar: jar });
}
