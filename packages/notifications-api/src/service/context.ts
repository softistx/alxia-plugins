import type { NotificationType } from '@softistx/notifications-contracts';
import { NotificationsError } from '../errors';
import type { NotifyScope, ServiceContext, ServiceOptions } from './types';

/** The context of a service; refuses two types with the same key. */
export function makeContext(options: ServiceOptions): ServiceContext {
	const types = new Map<string, NotificationType>();
	for (const type of options.types) {
		if (types.has(type.key)) {
			throw new Error(`notifications: duplicate type "${type.key}"`);
		}
		types.set(type.key, type);
	}
	return {
		recipients: options.recipients,
		events: options.events,
		realtime: options.realtime,
		types,
		texts: options.texts,
		now: options.now,
	};
}

export function tenantIdOf(scope: NotifyScope): string {
	return typeof scope.tenant === 'string' ? scope.tenant : scope.tenant.id;
}

export function typeOf(ctx: ServiceContext, key: string): NotificationType {
	const type = ctx.types.get(key);
	if (!type) {
		throw new NotificationsError('notifications.errors.unknown-type', {
			type: key,
		});
	}
	return type;
}

/** The user's locale in a tenant; `en` when the host does not know the user. */
export async function localeOf(
	ctx: ServiceContext,
	userId: string,
	tenantId: string,
): Promise<string> {
	const [contact] = await ctx.recipients.contactsOf([userId], {
		tenant: { id: tenantId },
	});
	return contact?.locale ?? 'en';
}
