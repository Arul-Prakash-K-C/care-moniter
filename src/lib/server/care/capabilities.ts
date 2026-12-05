import type { MemberRole, ShareScope } from '$lib/server/db/schema/care';

// MASTER_PROMPT section 5. Clinician links and emergency cards never use this table.
export const capabilities = [
	'document.upload',
	'record.view',
	'fact.verify',
	'medication.edit',
	'brief.create',
	'share.create',
	'share.revoke',
	'note.add',
	'emergency_card.edit',
	'member.manage',
	'consent.manage',
	'data.export',
	'data.delete',
	'access_log.view'
] as const;
export type Capability = (typeof capabilities)[number];

export type CapabilityContext = { shareScope?: ShareScope };

const contributorCapabilities = new Set<Capability>([
	'document.upload',
	'record.view',
	'brief.create',
	'note.add'
]);

export function can(role: MemberRole, capability: Capability, ctx: CapabilityContext = {}) {
	if (role === 'owner') return true;
	// "Emergency only": a contributor may share the emergency brief alone (scope `brief`),
	// never the source documents.
	if (capability === 'share.create') return ctx.shareScope === 'brief';
	return contributorCapabilities.has(capability);
}
