import type {
	NotificationChannels,
	NotificationType,
} from '@softistx/notifications-contracts';

/**
 * The channels that apply to a user for a type: the type's defaults for a
 * mandatory type, whatever the user stored; otherwise the user's choice over
 * the defaults. Pure, so the rules engine reuses it.
 */
export function resolveChannels(
	type: NotificationType,
	stored: Partial<NotificationChannels> | undefined,
): NotificationChannels {
	if (type.mandatory === true || stored === undefined) return type.defaults;
	return {
		inApp: stored.inApp ?? type.defaults.inApp,
		email: stored.email ?? type.defaults.email,
	};
}
