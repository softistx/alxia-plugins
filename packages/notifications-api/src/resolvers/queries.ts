import type { Service } from '../service';
import { type Context, guarded, own } from './context';

export function queryResolvers(service: Service) {
	return {
		notifications: (
			_: unknown,
			args: { first?: number; after?: string | null; unreadOnly?: boolean },
			ctx: Context,
		) =>
			guarded(async () => {
				const { userId, scope } = await own(ctx);
				return service.feed(scope, userId, {
					first: args.first ?? 20,
					after: args.after,
					unreadOnly: args.unreadOnly ?? false,
				});
			}),
		notificationUnreadCount: (_: unknown, __: unknown, ctx: Context) =>
			guarded(async () => {
				const { userId, scope } = await own(ctx);
				return service.unreadCount(scope, userId);
			}),
		notificationPreferences: (_: unknown, __: unknown, ctx: Context) =>
			guarded(async () => {
				const { userId, scope } = await own(ctx);
				return service.preferencesOf(scope, userId);
			}),
	};
}
