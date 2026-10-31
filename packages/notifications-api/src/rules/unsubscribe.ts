import type { NotificationType } from '@softistx/notifications-contracts';
import { NotificationsError } from '../errors';
import { resolveChannels } from '../preferences';
import type { NotificationsMongo } from '../service';
import { type UnsubscribeClaims, verifyUnsubscribeToken } from './token';

/**
 * Switches the e-mail channel of the token's type off for the token's user,
 * leaving the in-app channel as it is. Idempotent: a second click changes
 * nothing. A token of another tenant, a forged one or one for a mandatory
 * type is a `NotificationsError` (`invalid-unsubscribe`, `mandatory-type`).
 */
export async function unsubscribe(
	secret: string | undefined,
	types: ReadonlyMap<string, NotificationType>,
	scope: { tenant: { id: string } | string; mongo: NotificationsMongo },
	token: string,
): Promise<UnsubscribeClaims> {
	const claims =
		secret === undefined ? null : verifyUnsubscribeToken(secret, token);
	const tenant =
		typeof scope.tenant === 'string' ? scope.tenant : scope.tenant.id;
	const type = claims === null ? undefined : types.get(claims.type);
	if (claims === null || claims.tenant !== tenant || type === undefined) {
		throw new NotificationsError('notifications.errors.invalid-unsubscribe');
	}
	if (type.mandatory === true) {
		throw new NotificationsError('notifications.errors.mandatory-type', {
			type: type.key,
		});
	}
	const collection = scope.mongo.db.notifications_preferences;
	const stored = await collection.findFirst({
		userId: claims.userId,
		type: type.key,
	});
	await collection.upsert(
		{ userId: claims.userId, type: type.key },
		{
			inApp: resolveChannels(type, stored ?? undefined).inApp,
			email: false,
		},
	);
	return claims;
}
