// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
	namespace App {
		interface Locals {
			requestId: string;
			/** Signed-in caregiver; `phone` is E.164 and must never be logged. */
			user: { id: string; phone: string | null } | null;
			/** `createdAt` is the time of the last OTP verification (see requireRecentVerification). */
			session: { id: string; createdAt: Date; expiresAt: Date } | null;
		}
		interface Error {
			message: string;
			requestId?: string;
		}
	}
}

export {};
