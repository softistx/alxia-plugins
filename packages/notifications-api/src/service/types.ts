import type { EventInput } from '@alxia/events';
import type { ReadDocumentOf, TypedCollection } from '@nxgt/mongo';
import type {
	NotificationType,
	Recipients,
} from '@softistx/notifications-contracts';
import type { items, preferences } from '../collections';
import type { RealtimeChannel } from '../realtime';
import type { Params } from '../render';
import type { Texts } from '../texts';

export type Item = ReadDocumentOf<typeof items>;

/** The two collections the module owns, on any handle that holds them (its own, or a dependent module's). */
export interface NotificationsMongo {
	/** Present on a real handle; `notify` writes the item and its event in one transaction (it joins the caller's). */
	transaction?<T>(fn: (tx: NotificationsMongo) => Promise<T>): Promise<T>;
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

/**
 * What `notify` did. `muted` wins over `duplicate`: the user's in-app
 * preference is checked first, so a muted recipient notified again with the
 * same `eventId` gets `muted`, never `duplicate`.
 */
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

/** What `notify` needs of the host's `Events`: its `emit`. */
export interface EventsEmitter {
	emit(source: never, event: EventInput): Promise<unknown>;
}

export interface ServiceOptions {
	readonly recipients: Recipients;
	/** The host's events, read when needed (it is built after the modules). */
	readonly events?: (() => EventsEmitter) | undefined;
	readonly realtime?: RealtimeChannel | undefined;
	readonly types: readonly NotificationType[];
	readonly texts: Texts;
	readonly now: () => Date;
}

/** What every service function takes first: data only, no closures. */
export interface ServiceContext {
	readonly recipients: Recipients;
	readonly events?: (() => EventsEmitter) | undefined;
	readonly realtime?: RealtimeChannel | undefined;
	readonly types: ReadonlyMap<string, NotificationType>;
	readonly texts: Texts;
	readonly now: () => Date;
}
