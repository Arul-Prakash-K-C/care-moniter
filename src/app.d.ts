// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
	namespace App {
		interface Locals {
			requestId: string;
			/**
			 * Signed-in caregiver: a phone account (`phone` is E.164) or an email account (`email`,
			 * lowercased). Neither may ever be logged.
			 */
			user: { id: string; phone: string | null; email: string | null } | null;
			/** `createdAt` is the time of the last OTP verification (see requireRecentVerification). */
			session: { id: string; createdAt: Date; expiresAt: Date } | null;
			/** The raw `circle` cookie: a selector only, re-checked by getActiveMembership. */
			selectedCircle?: string | null;
		}
		interface Error {
			message: string;
			requestId?: string;
		}
	}
}

export {};
