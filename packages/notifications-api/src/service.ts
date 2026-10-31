import {
	ConflictError,
	InvalidCursorError,
	isObjectIdString,
	type ReadDocumentOf,
	type TypedCollection,
	toObjectId,
} from '@nxgt/mongo';
import type {
	NotificationType,
	Recipients,
} from '@softistx/notifications-contracts';
import type { items, preferences } from './collections';
import { NotificationsError } from './errors';
import { resolveChannels } from './preferences';
import { lookup, type Params, type Rendered, renderTemplate } from './render';
import { GENERIC_TEMPLATE, type Texts } from './texts';

type Item = ReadDocumentOf<typeof items>;

/** The two collections the module owns, on any handle that holds them (its own, or a dependent module's). */
export interface NotificationsMongo {
	readonly db: {
		readonly notifications_items: TypedCollection<typeof items>;
		readonly notifications_preferences: TypedCollection<typeof preferences>;
	};
}

/**
 * Where `notify` writes: the tenant and its handle. A request's scope, a
 * subscriber's context (`tenant` is an id there) and a `forModule` handle with
 * a tenant all fit.
 */
export interface NotifyScope {
	readonly tenant: { readonly id: string } | string;
	readonly mongo: NotificationsMongo;
}

export interface NotifyInput {
	readonly userId: string;
	/** A `NotificationType.key` the host declared. */
	readonly type: string;
	/** Makes the call idempotent with `userId` and `type`: the event id, or any key the caller owns. */
	readonly eventId: string;
	/** The texts' key prefix (`<key>.title`, `<key>.body`); without one, `title` is required. */
	readonly templateKey?: string;
	readonly params?: Params;
	/** A text to show as is (the generic template), or the fallback if `templateKey` has no text. */
	readonly title?: string;
	readonly body?: string;
	/** A path inside the application. */
	readonly link?: string;
}

export type NotifyResult =
	| { readonly status: 'created'; readonly id: string }
	| { readonly status: 'duplicate'; readonly id: string }
	/** The user switched the in-app channel of this type off. */
	| { readonly status: 'muted' };

export interface FeedOptions {
	readonly first: number;
	readonly after?: string | null | undefined;
	readonly unreadOnly: boolean;
}

export interface FeedPage {
	readonly nodes: readonly NotificationView[];
	readonly pageInfo: { hasNextPage: boolean; endCursor: string | null };
	readonly totalCount: number;
}

export interface NotificationView {
	readonly id: string;
	readonly type: string;
	readonly title: string;
	readonly body: string | null;
	readonly link: string | null;
	readonly readAt: string | null;
	readonly createdAt: string;
}

export interface PreferenceView {
	readonly type: string;
	readonly label: string;
	readonly inApp: boolean;
	readonly email: boolean;
	readonly mandatory: boolean;
}

export interface ServiceOptions {
	readonly recipients: Recipients;
	readonly types: readonly NotificationType[];
	readonly texts: Texts;
	readonly now: () => Date;
}

const MAX_PAGE = 100;
const tenantIdOf = (scope: NotifyScope) =>
	typeof scope.tenant === 'string' ? scope.tenant : scope.tenant.id;

export function createService(options: ServiceOptions) {
	const { recipients, texts, now } = options;
	const types = new Map<string, NotificationType>();
	for (const type of options.types) {
		if (types.has(type.key)) {
			throw new Error(`notifications: duplicate type "${type.key}"`);
		}
		types.set(type.key, type);
	}
	const typeOf = (key: string): NotificationType => {
		const type = types.get(key);
		if (!type) {
			throw new NotificationsError('notifications.errors.unknown-type', {
				type: key,
			});
		}
		return type;
	};

	/** The user's locale in a tenant; `en` when the host does not know the user. */
	async function localeOf(userId: string, tenantId: string): Promise<string> {
		const [contact] = await recipients.contactsOf([userId], {
			tenant: { id: tenantId },
		});
		return contact?.locale ?? 'en';
	}

	/** Rendered now in the viewer's locale; the stored text when the template is gone. */
	function view(item: Item, locale: string): NotificationView {
		const text: Rendered = renderTemplate(
			texts,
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

	async function notify(
		scope: NotifyScope,
		input: NotifyInput,
	): Promise<NotifyResult> {
		const type = typeOf(input.type);
		const { notifications_items: collection, notifications_preferences } =
			scope.mongo.db;
		const stored = await notifications_preferences.findFirst({
			userId: input.userId,
			type: type.key,
		});
		if (!resolveChannels(type, stored ?? undefined).inApp) {
			return { status: 'muted' };
		}
		const existing = await collection.findFirst({
			userId: input.userId,
			type: type.key,
			eventId: input.eventId,
		});
		if (existing) {
			return { status: 'duplicate', id: existing._id.toHexString() };
		}

		const templateKey =
			input.templateKey ?? (input.title !== undefined ? GENERIC_TEMPLATE : '');
		const params: Params =
			input.templateKey === undefined
				? { title: input.title ?? '', body: input.body ?? '' }
				: (input.params ?? {});
		const locale = await localeOf(input.userId, tenantIdOf(scope));
		const rendered =
			templateKey === ''
				? undefined
				: renderTemplate(texts, locale, templateKey, params);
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
		try {
			const created = await collection.create({
				userId: input.userId,
				type: type.key,
				eventId: input.eventId,
				templateKey,
				params,
				text,
				link: input.link ?? null,
				readAt: null,
			});
			return { status: 'created', id: created._id.toHexString() };
		} catch (error) {
			// Lost a race with the same event: the unique index decides.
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

	async function feed(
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
		const locale = await localeOf(userId, tenantIdOf(scope));
		return {
			nodes: result.items.map((item) => view(item, locale)),
			pageInfo: {
				hasNextPage: result.nextCursor !== null,
				endCursor: result.nextCursor,
			},
			totalCount: await collection.count(filter),
		};
	}

	const unreadCount = (scope: NotifyScope, userId: string) =>
		scope.mongo.db.notifications_items.count({ userId, readAt: null });

	/** Marks the user's own unread notifications among `ids`; other users' ids change nothing. */
	function markRead(
		scope: NotifyScope,
		userId: string,
		ids: readonly string[],
	): Promise<number> {
		const objectIds = ids.filter(isObjectIdString).map((id) => toObjectId(id));
		if (objectIds.length === 0) return Promise.resolve(0);
		return scope.mongo.db.notifications_items.updateMany(
			{ userId, readAt: null, _id: { $in: objectIds } },
			{ readAt: now() },
			{ audit: false },
		);
	}

	const markAllRead = (scope: NotifyScope, userId: string) =>
		scope.mongo.db.notifications_items.updateMany(
			{ userId, readAt: null },
			{ readAt: now() },
			{ audit: false },
		);

	function labelOf(type: NotificationType, locale: string): string {
		const key = type.labelKey ?? `notifications.types.${type.key}`;
		return lookup(texts, locale, key) ?? key;
	}

	function preferenceView(
		type: NotificationType,
		stored: { inApp: boolean; email: boolean } | undefined,
		locale: string,
	): PreferenceView {
		return {
			type: type.key,
			label: labelOf(type, locale),
			...resolveChannels(type, stored),
			mandatory: type.mandatory === true,
		};
	}

	async function preferencesOf(
		scope: NotifyScope,
		userId: string,
	): Promise<PreferenceView[]> {
		const rows = await scope.mongo.db.notifications_preferences.findMany({
			filter: { userId },
		});
		const byType = new Map(rows.map((row) => [row.type, row]));
		const locale = await localeOf(userId, tenantIdOf(scope));
		return [...types.values()].map((type) =>
			preferenceView(type, byType.get(type.key), locale),
		);
	}

	async function setPreference(
		scope: NotifyScope,
		userId: string,
		input: { type: string; inApp: boolean; email: boolean },
	): Promise<PreferenceView> {
		const type = typeOf(input.type);
		if (type.mandatory === true) {
			throw new NotificationsError('notifications.errors.mandatory-type', {
				type: type.key,
			});
		}
		const row = await scope.mongo.db.notifications_preferences.upsert(
			{ userId, type: type.key },
			{ inApp: input.inApp, email: input.email },
		);
		return preferenceView(type, row, await localeOf(userId, tenantIdOf(scope)));
	}

	return {
		notify,
		feed,
		unreadCount,
		markRead,
		markAllRead,
		preferencesOf,
		setPreference,
		localeOf,
	};
}

export type Service = ReturnType<typeof createService>;
