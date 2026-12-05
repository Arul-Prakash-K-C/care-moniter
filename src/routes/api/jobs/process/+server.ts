import { createHash, timingSafeEqual } from 'node:crypto';
import { error, json, type RequestHandler } from '@sveltejs/kit';
import { getDb } from '$lib/server/db';
import { getServerEnv } from '$lib/server/config/env';
import { processPendingJobs } from '$lib/server/care/processing';

const digest = (value: string) => createHash('sha256').update(value).digest();

/** Vercel Cron (GET, every 5 minutes) with `Authorization: Bearer $CRON_SECRET`. */
const handler: RequestHandler = async ({ request }) => {
	const secret = getServerEnv().CRON_SECRET;
	// Fail closed: without a configured secret nobody can trigger processing.
	if (!secret) error(503, 'Job processing is not configured.');
	const given = request.headers.get('authorization') ?? '';
	if (!timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) error(401, 'Unauthorized');
	return json(await processPendingJobs(getDb()));
};

export const GET = handler;
export const POST = handler;
