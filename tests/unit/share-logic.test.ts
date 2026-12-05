import { describe, expect, it } from 'vitest';
import {
	createSessionValue,
	hashPin,
	hashToken,
	hasValidSession,
	shareStatus,
	snapshotPageKeys,
	verifyPin,
	type Share
} from '$lib/server/care/shares';
import { BRIEF_NOTICE, type EmergencyBrief } from '$lib/types/care';

const docA = '11111111-1111-4111-8111-111111111111';
const docB = '22222222-2222-4222-8222-222222222222';

function share(overrides: Partial<Share> = {}): Share {
	return {
		id: '33333333-3333-4333-8333-333333333333',
		circleId: '44444444-4444-4444-8444-444444444444',
		briefId: '55555555-5555-4555-8555-555555555555',
		tokenHash: 'x',
		scope: 'brief',
		label: null,
		pinHash: 'scrypt$salt$hash',
		pinFailedCount: 0,
		lockedUntil: null,
		expiresAt: new Date('2026-12-06T00:00:00Z'),
		revokedAt: null,
		createdBy: null,
		createdAt: new Date('2026-12-05T00:00:00Z'),
		updatedAt: new Date('2026-12-05T00:00:00Z'),
		...overrides
	};
}

describe('share token and PIN hashing', () => {
	it('hashes tokens with SHA-256 hex, never echoing the token', () => {
		const hash = hashToken('abc');
		expect(hash).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
		expect(hashToken('abc')).toBe(hash);
	});

	it('stores PINs with a random salt and verifies only the right PIN', async () => {
		const first = await hashPin('4821');
		const second = await hashPin('4821');
		expect(first).not.toBe(second);
		expect(first).not.toContain('4821');
		expect(await verifyPin('4821', first)).toBe(true);
		expect(await verifyPin('4822', first)).toBe(false);
		expect(await verifyPin('4821', 'plain$4821')).toBe(false);
	});
});

describe('share status', () => {
	const now = new Date('2026-12-05T12:00:00Z');
	it('is revoked, expired, locked or active in that order', () => {
		expect(shareStatus(share(), now)).toBe('active');
		expect(shareStatus(share({ lockedUntil: new Date('2026-12-05T12:10:00Z') }), now)).toBe(
			'locked'
		);
		expect(shareStatus(share({ lockedUntil: new Date('2026-12-05T11:00:00Z') }), now)).toBe(
			'active'
		);
		expect(shareStatus(share({ expiresAt: now }), now)).toBe('expired');
		expect(shareStatus(share({ expiresAt: now, revokedAt: now }), now)).toBe('revoked');
	});
});

describe('share session value', () => {
	const now = new Date('2026-12-05T12:00:00Z');
	it('is valid for 30 minutes and only for its own share and PIN hash', () => {
		const value = createSessionValue(share(), now);
		expect(hasValidSession(share(), value, now)).toBe(true);
		expect(hasValidSession(share(), value, new Date(now.getTime() + 29 * 60_000))).toBe(true);
		expect(hasValidSession(share(), value, new Date(now.getTime() + 30 * 60_000))).toBe(false);
		expect(hasValidSession(share({ id: '66666666-6666-4666-8666-666666666666' }), value, now)).toBe(
			false
		);
		expect(hasValidSession(share({ pinHash: 'scrypt$other$hash' }), value, now)).toBe(false);
		expect(hasValidSession(share(), undefined, now)).toBe(false);
		expect(hasValidSession(share(), `${value}x`, now)).toBe(false);
	});
});

describe('snapshot page keys', () => {
	it('collects every cited page across all sections, once each', () => {
		const brief: EmergencyBrief = {
			header: {
				name: 'S. Raman (synthetic)',
				age: 64,
				sex: 'male',
				preferredLanguage: 'ta',
				emergencyContacts: [],
				generatedAt: '2026-12-05T00:00:00Z',
				notice: BRIEF_NOTICE
			},
			allergies: {
				status: 'listed',
				confirmedAt: null,
				lines: [
					{
						text: 'Sulfa drugs (rash)',
						verification: 'auto',
						source: { documentId: docA, pageNo: 2 }
					}
				]
			},
			bloodThinning: [
				{
					text: 'Clopidogrel 75 mg',
					verification: 'verified',
					source: { documentId: docA, pageNo: 1 }
				}
			],
			conditions: [
				{ text: 'Stroke', verification: 'auto', source: { documentId: docA, pageNo: 1 } }
			],
			otherMedicines: [],
			recentAdmissions: [],
			latestResults: [],
			baseline: [{ text: 'Walks with a stick', verification: 'verified' }],
			tonight: {
				lastSeenNormalAt: null,
				lines: [{ text: 'Note', verification: 'auto', source: { documentId: docB, pageNo: 3 } }]
			},
			gaps: []
		};
		expect([...snapshotPageKeys(brief)].sort()).toEqual(
			[`${docA}:1`, `${docA}:2`, `${docB}:3`].sort()
		);
	});
});
