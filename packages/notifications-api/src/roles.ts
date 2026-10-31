/** The three generic tiers a plugin names its grants after (plan, Q7). */
export interface RoleTiers {
	readonly admin: readonly string[];
	readonly manager: readonly string[];
	readonly member: readonly string[];
}

export const DEFAULT_ROLES: RoleTiers = {
	admin: ['admin'],
	manager: ['manager'],
	member: ['member'],
};

export const PERMISSIONS = [
	'notifications:read',
	'notifications:manage',
] as const;

/** What each tier holds. Own-feed access never depends on a grant. */
const TIER_GRANTS = {
	admin: ['notifications:read', 'notifications:manage'],
	manager: ['notifications:read'],
	member: ['notifications:read'],
} as const;

/** `defaultGrants` keyed by the host's role names: a role in several tiers gets their union. */
export function defaultGrantsFor(
	roles: RoleTiers,
): Record<string, readonly string[]> {
	const grants: Record<string, string[]> = {};
	for (const tier of ['admin', 'manager', 'member'] as const) {
		for (const role of roles[tier]) {
			const held = grants[role] ?? [];
			for (const permission of TIER_GRANTS[tier]) {
				if (!held.includes(permission)) held.push(permission);
			}
			grants[role] = held;
		}
	}
	return grants;
}
