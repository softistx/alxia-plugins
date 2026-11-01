import { InvalidCursorError, isObjectIdString, toObjectId } from '@nxgt/mongo';
import { NotificationsError } from '../errors';
import { type Rendered, renderTemplate } from '../render';
import { localeOf, tenantIdOf } from './context';
import type {
	FeedOptions,
	FeedPage,
	Item,
	NotificationView,
	NotifyScope,
	ServiceContext,
} from './types';

const MAX_PAGE = 100;

/** Rendered now in the viewer's locale; the stored text when the template is gone. */
function view(
	ctx: ServiceContext,
	item: Item,
	locale: string,
): NotificationView {
	const text: Rendered = renderTemplate(
		ctx.texts,
		locale,
		item.templateKey,
		item.params,
	) ?? { title: item.text.title, body: item.text.body };
	return {
		id: item._id.toHexString(),
		type: item.type,
		title: text.title,
		body: text.body,
		link: item.link,
		readAt: item.readAt ? item.readAt.toISOString() : null,
		createdAt: item.createdAt.toISOString(),
	};
}

export async function feed(
	ctx: ServiceContext,
	scope: NotifyScope,
	userId: string,
	page: FeedOptions,
): Promise<FeedPage> {
	const collection = scope.mongo.db.notifications_items;
	const limit = Math.min(Math.max(Math.trunc(page.first), 1), MAX_PAGE);
	const filter = page.unreadOnly ? { userId, readAt: null } : { userId };
	let result: Awaited<ReturnType<typeof collection.paginateByCursor>>;
	try {
		result = await collection.paginateByCursor({
			filter,
			limit,
			after: page.after ?? null,
			orderBy: '_id',
			direction: 'desc',
			// A cursor is good for this user and this filter only.
			scope: `${userId}:${page.unreadOnly ? 'unread' : 'all'}`,
		});
	} catch (error) {
		if (error instanceof InvalidCursorError) {
			throw new NotificationsError('notifications.errors.invalid-cursor');
		}
		throw error;
	}
	const locale = await localeOf(ctx, userId, tenantIdOf(scope));
	return {
		nodes: result.items.map((item) => view(ctx, item, locale)),
		pageInfo: {
			hasNextPage: result.nextCursor !== null,
			endCursor: result.nextCursor,
		},
		totalCount: await collection.count(filter),
	};
}

/** One of the user's own notifications, rendered for them; `null` when it is not theirs or not (yet) visible. */
export async function one(
	ctx: ServiceContext,
	scope: NotifyScope,
	userId: string,
	id: string,
): Promise<NotificationView | null> {
	if (!isObjectIdString(id)) return null;
	const item = await scope.mongo.db.notifications_items.findFirst({
		_id: toObjectId(id),
		userId,
	});
	if (!item) return null;
	return view(ctx, item, await localeOf(ctx, userId, tenantIdOf(scope)));
}

export const unreadCount = (
	_ctx: ServiceContext,
	scope: NotifyScope,
	userId: string,
) => scope.mongo.db.notifications_items.count({ userId, readAt: null });

/** Tells the user's live subscriptions that unread notifications were read. Best effort: pub/sub never fails the write. */
async function announceRead(
	ctx: ServiceContext,
	scope: NotifyScope,
	userId: string,
	changed: number,
): Promise<number> {
	if (changed > 0 && ctx.realtime) {
		await ctx.realtime
			.publish({
				tenant: tenantIdOf(scope),
				userId,
				kind: 'read',
				notificationId: null,
			})
			.catch(() => undefined);
	}
	return changed;
}

/** Marks the user's own unread notifications among `ids`; other users' ids change nothing. */
export async function markRead(
	ctx: ServiceContext,
	scope: NotifyScope,
	userId: string,
	ids: readonly string[],
): Promise<number> {
	const objectIds = ids.filter(isObjectIdString).map((id) => toObjectId(id));
	if (objectIds.length === 0) return 0;
	const changed = await scope.mongo.db.notifications_items.updateMany(
		{ userId, readAt: null, _id: { $in: objectIds } },
		{ readAt: ctx.now() },
		{ audit: false },
	);
	return announceRead(ctx, scope, userId, changed);
}

export async function markAllRead(
	ctx: ServiceContext,
	scope: NotifyScope,
	userId: string,
): Promise<number> {
	const changed = await scope.mongo.db.notifications_items.updateMany(
		{ userId, readAt: null },
		{ readAt: ctx.now() },
		{ audit: false },
	);
	return announceRead(ctx, scope, userId, changed);
}
