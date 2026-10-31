/**
 * The part of a request's tenant scope a port needs: which tenant. Any
 * `@alxia/tenancy` `TenantScope` satisfies it, so a host passes its scope
 * through unchanged and this package stays free of runtime dependencies.
 */
export interface RecipientsScope {
	readonly tenant: { readonly id: string };
}

/** How to reach one user. */
export interface Contact {
	readonly userId: string;
	/** Absent when the user has no address: no mail goes to them. */
	readonly email?: string | undefined;
	readonly name: string;
	/** A locale tag, for example `fr`: the language of the user's texts. */
	readonly locale: string;
	/** An inactive user (disabled, left) is still returned, flagged, so the plugin can skip them. */
	readonly active: boolean;
}

/**
 * The host's users, as the plugin needs them. The host implements it over its
 * own collections; the plugin never reads them.
 */
export interface Recipients {
	/**
	 * The contacts of `userIds` in the scope's tenant. An id with no user in
	 * that tenant is left out; an id given twice yields one contact; the order
	 * is not specified.
	 */
	contactsOf(
		userIds: readonly string[],
		scope: RecipientsScope,
	): Promise<readonly Contact[]>;
}
