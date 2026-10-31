import { ConflictError } from '@nxgt/mongo';
import { notificationCreated } from '@softistx/notifications-contracts';
import { NotificationsError } from '../errors';
import { resolveChannels } from '../preferences';
import { type Params, type Rendered, renderTemplate } from '../render';
import { GENERIC_TEMPLATE } from '../texts';
import { localeOf, tenantIdOf, typeOf } from './context';
import type {
	NotificationsMongo,
	NotifyInput,
	NotifyResult,
	NotifyScope,
	ServiceContext,
} from './types';

export async function notify(
	ctx: ServiceContext,
	scope: NotifyScope,
	input: NotifyInput,
): Promise<NotifyResult> {
	const type = typeOf(ctx, input.type);
	const { notifications_items: collection, notifications_preferences } =
		scope.mongo.db;
	const stored = await notifications_preferences.findFirst({
		userId: input.userId,
		type: type.key,
	});
	// Checked before anything is written, so `muted` wins over `duplicate`.
	if (!resolveChannels(type, stored ?? undefined).inApp) {
		return { status: 'muted' };
	}

	const templateKey =
		input.templateKey ?? (input.title !== undefined ? GENERIC_TEMPLATE : '');
	const params: Params =
		input.templateKey === undefined
			? { title: input.title ?? '', body: input.body ?? '' }
			: (input.params ?? {});
	const locale = await localeOf(ctx, input.userId, tenantIdOf(scope));
	const rendered =
		templateKey === ''
			? undefined
			: renderTemplate(ctx.texts, locale, templateKey, params);
	const text: Rendered | undefined =
		rendered ??
		(input.title === undefined
			? undefined
			: { title: input.title, body: input.body ?? null });
	if (!text) {
		throw new NotificationsError('notifications.errors.unknown-template', {
			templateKey,
		});
	}
	const tenantId = tenantIdOf(scope);
	const write = async (mongo: NotificationsMongo): Promise<string> => {
		const created = await mongo.db.notifications_items.create({
			userId: input.userId,
			type: type.key,
			eventId: input.eventId,
			templateKey,
			params,
			text,
			link: input.link ?? null,
			readAt: null,
		});
		const id = created._id.toHexString();
		const events = ctx.events?.();
		if (events) {
			// Safe: the handle is the host's, in a transaction, as `emit` asks.
			await events.emit(
				{ tenant: { id: tenantId }, mongo } as never,
				notificationCreated({
					notificationId: id,
					userId: input.userId,
					type: type.key,
					createdAt: created.createdAt.toISOString(),
				}),
			);
		}
		return id;
	};
	try {
		// The item and its event commit together; `transaction` joins the caller's (a subscriber's) when there is one.
		const id =
			ctx.events && scope.mongo.transaction
				? await scope.mongo.transaction(write)
				: await write(scope.mongo);
		return { status: 'created', id };
	} catch (error) {
		// The unique index on { userId, type, eventId } decides.
		if (!(error instanceof ConflictError)) throw error;
		const winner = await collection.findFirst({
			userId: input.userId,
			type: type.key,
			eventId: input.eventId,
		});
		if (!winner) throw error;
		return { status: 'duplicate', id: winner._id.toHexString() };
	}
}
