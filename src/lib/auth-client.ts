import { createAuthClient } from 'better-auth/svelte';
import { emailOTPClient, phoneNumberClient } from 'better-auth/client/plugins';

// Browser-safe client. It contains no database credentials or Better Auth secret.
export const authClient = createAuthClient({ plugins: [phoneNumberClient(), emailOTPClient()] });
