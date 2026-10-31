import { makeContext } from './context';
import { feed, markAllRead, markRead, unreadCount } from './feed';
import { notify } from './notify';
import { preferencesOf, setPreference } from './preferences';
import type {
	FeedOptions,
	NotifyInput,
	NotifyScope,
	ServiceOptions,
} from './types';

export type {
	FeedOptions,
	FeedPage,
	NotificationsMongo,
	NotificationView,
	NotifyInput,
	NotifyResult,
	NotifyScope,
	PreferenceView,
	ServiceOptions,
} from './types';

/** Binds the plain functions to one context: the service the module and its resolvers share. */
export function createService(options: ServiceOptions) {
	const ctx = makeContext(options);
	return {
		notify: (scope: NotifyScope, input: NotifyInput) =>
			notify(ctx, scope, input),
		feed: (scope: NotifyScope, userId: string, page: FeedOptions) =>
			feed(ctx, scope, userId, page),
		unreadCount: (scope: NotifyScope, userId: string) =>
			unreadCount(ctx, scope, userId),
		markRead: (scope: NotifyScope, userId: string, ids: readonly string[]) =>
			markRead(ctx, scope, userId, ids),
		markAllRead: (scope: NotifyScope, userId: string) =>
			markAllRead(ctx, scope, userId),
		preferencesOf: (scope: NotifyScope, userId: string) =>
			preferencesOf(ctx, scope, userId),
		setPreference: (
			scope: NotifyScope,
			userId: string,
			input: { type: string; inApp: boolean; email: boolean },
		) => setPreference(ctx, scope, userId, input),
	};
}

export type Service = ReturnType<typeof createService>;
