import type { NotificationType } from '@softistx/notifications-contracts';
import { NotificationsError } from '../errors';
import { resolveChannels } from '../preferences';
import { lookup } from '../render';
import { localeOf, tenantIdOf, typeOf } from './context';
import type { NotifyScope, PreferenceView, ServiceContext } from './types';

function labelOf(
	ctx: ServiceContext,
	type: NotificationType,
	locale: string,
): string {
	const key = type.labelKey ?? `notifications.types.${type.key}`;
	return lookup(ctx.texts, locale, key) ?? key;
}

function preferenceView(
	ctx: ServiceContext,
	type: NotificationType,
	stored: { inApp: boolean; email: boolean } | undefined,
	locale: string,
): PreferenceView {
	return {
		type: type.key,
		label: labelOf(ctx, type, locale),
		...resolveChannels(type, stored),
		mandatory: type.mandatory === true,
	};
}

export async function preferencesOf(
	ctx: ServiceContext,
	scope: NotifyScope,
	userId: string,
): Promise<PreferenceView[]> {
	const rows = await scope.mongo.db.notifications_preferences.findMany({
		filter: { userId },
	});
	const byType = new Map(rows.map((row) => [row.type, row]));
	const locale = await localeOf(ctx, userId, tenantIdOf(scope));
	return [...ctx.types.values()].map((type) =>
		preferenceView(ctx, type, byType.get(type.key), locale),
	);
}

export async function setPreference(
	ctx: ServiceContext,
	scope: NotifyScope,
	userId: string,
	input: { type: string; inApp: boolean; email: boolean },
): Promise<PreferenceView> {
	const type = typeOf(ctx, input.type);
	if (type.mandatory === true) {
		throw new NotificationsError('notifications.errors.mandatory-type', {
			type: type.key,
		});
	}
	const row = await scope.mongo.db.notifications_preferences.upsert(
		{ userId, type: type.key },
		{ inApp: input.inApp, email: input.email },
	);
	return preferenceView(
		ctx,
		type,
		row,
		await localeOf(ctx, userId, tenantIdOf(scope)),
	);
}
