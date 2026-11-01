import type { Contact, Recipients, RecipientsScope } from '../ports';

/** A `Recipients` that keeps contacts per tenant in memory, for specs. */
export interface InMemoryRecipients extends Recipients {
	/** Registers a contact in a tenant; the same user id again replaces it. */
	add(tenantId: string, contact: Contact): void;
}

export function inMemoryRecipients(): InMemoryRecipients {
	const byTenant = new Map<string, Map<string, Contact>>();
	return {
		add(tenantId, contact) {
			const contacts = byTenant.get(tenantId) ?? new Map<string, Contact>();
			contacts.set(contact.userId, contact);
			byTenant.set(tenantId, contacts);
		},
		async contactsOf(userIds, scope: RecipientsScope) {
			const contacts = byTenant.get(scope.tenant.id);
			if (!contacts) return [];
			const found: Contact[] = [];
			for (const id of new Set(userIds)) {
				const contact = contacts.get(id);
				if (contact) found.push(contact);
			}
			return found;
		},
	};
}
