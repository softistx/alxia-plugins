import { ConflictError } from '@nxgt/mongo';
import { notificationCreated } from '@softistx/notifications-contracts';
import { resolveChannels } from '../preferences';
import { tenantIdOf, typeOf } from './context';
import { textOf } from './text';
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

	const { templateKey, params, text } = await textOf(ctx, scope, input);
	const tenantId = tenantIdOf(scope);
	const key = { userId: input.userId, type: type.key, eventId: input.eventId };
	const write = async (mongo: NotificationsMongo): Promise<NotifyResult> => {
		// Looked up first, never caught from the unique index: inside a subscriber's
		// transaction a duplicate-key error aborts it, so a repeat must not reach the insert.
		const winner = await mongo.db.notifications_items.findFirst(key);
		if (winner) return { status: 'duplicate', id: winner._id.toHexString() };
		const created = await mongo.db.notifications_items.create({
			...key,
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
		return { status: 'created', id };
	};
	// The item and its event commit together; `transaction` joins the caller's (a subscriber's) when there is one.
	if (ctx.events && scope.mongo.transaction) {
		return scope.mongo.transaction(write);
	}
	try {
		return await write(scope.mongo);
	} catch (error) {
		// Outside any transaction of ours a concurrent insert can still win the unique index: the winner decides.
		if (!(error instanceof ConflictError)) throw error;
		const winner = await collection.findFirst(key);
		if (!winner) throw error;
		return { status: 'duplicate', id: winner._id.toHexString() };
	}
}
