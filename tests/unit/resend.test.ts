import { beforeEach, describe, expect, it, vi } from 'vitest';

const env: Record<string, string | undefined> = {};
vi.mock('$env/dynamic/private', () => ({ env }));

async function load() {
	vi.resetModules();
	return import('$lib/server/integrations/resend');
}

const message = { to: 'someone@example.com', subject: 'Subject', text: 'Body' };

describe('Resend adapter', () => {
	beforeEach(() => {
		for (const key of Object.keys(env)) delete env[key];
		env.RESEND_API_KEY = 're_unit_key';
		env.EMAIL_FROM = 'CareThread <codes@example.com>';
	});

	it('posts JSON to the Resend emails endpoint with a bearer key', async () => {
		const { sendEmail, RESEND_URL } = await load();
		const fetchImpl = vi.fn(async () => Response.json({ id: 'email_1' }));
		const result = await sendEmail(message, fetchImpl as unknown as typeof fetch);
		expect(result).toEqual({ ok: true, value: { providerMessageId: 'email_1' } });
		expect(RESEND_URL).toBe('https://api.resend.com/emails');
		const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
		expect(url).toBe('https://api.resend.com/emails');
		expect(init.method).toBe('POST');
		expect(init.headers).toMatchObject({
			Authorization: 'Bearer re_unit_key',
			'Content-Type': 'application/json'
		});
		expect(JSON.parse(String(init.body))).toEqual({
			from: 'CareThread <codes@example.com>',
			to: ['someone@example.com'],
			subject: 'Subject',
			text: 'Body'
		});
	});

	it.each([
		[401, 'unauthorized', false],
		[403, 'unauthorized', false],
		[422, 'invalid_request', false],
		[429, 'rate_limited', true],
		[500, 'provider_unavailable', true],
		[400, 'invalid_configuration', false]
	])('maps HTTP %i to %s with safe codes only', async (status, code, retryable) => {
		const { sendEmail } = await load();
		const fetchImpl = vi.fn(async () =>
			Response.json({ message: 'leak someone@example.com' }, { status })
		);
		const result = await sendEmail(message, fetchImpl as unknown as typeof fetch);
		expect(result).toEqual({ ok: false, code, retryable });
		expect(JSON.stringify(result)).not.toContain('someone@example.com');
	});

	it('maps network failures and timeouts', async () => {
		const { sendEmail } = await load();
		const network = vi.fn(async () => {
			throw new TypeError('fetch failed');
		});
		expect(await sendEmail(message, network as unknown as typeof fetch)).toEqual({
			ok: false,
			code: 'provider_unavailable',
			retryable: true
		});
		const slow = vi.fn(
			(_url: string, init: RequestInit) =>
				new Promise<Response>((_resolve, reject) =>
					init.signal!.addEventListener('abort', () =>
						reject(new DOMException('aborted', 'AbortError'))
					)
				)
		);
		expect(await sendEmail(message, slow as unknown as typeof fetch, 5)).toEqual({
			ok: false,
			code: 'timeout',
			retryable: true
		});
	});

	it('returns not_configured without a key and never calls fetch', async () => {
		delete env.RESEND_API_KEY;
		delete env.EMAIL_FROM;
		const { sendEmail } = await load();
		const fetchImpl = vi.fn();
		expect(await sendEmail(message, fetchImpl as unknown as typeof fetch)).toEqual({
			ok: false,
			code: 'not_configured',
			retryable: false
		});
		expect(fetchImpl).not.toHaveBeenCalled();
	});
});
