import { NotificationsError, toGraphqlError } from '../errors';
import { type Change, keyOf, liveStream, SKIP } from '../realtime';
import type { Service } from '../service';
import { type Context, guarded, own } from './context';

/** The changes of the viewer's own stream, once more checked against the viewer and the tenant. */
function mine(
	realtime: NonNullable<Service['realtime']>,
	tenant: string,
	userId: string,
) {
	const source = realtime.stream(keyOf(tenant, userId));
	const isMine = (change: Change) =>
		change.tenant === tenant && change.userId === userId;
	return { source, isMine };
}

async function live(ctx: Context, service: Service) {
	if (!service.realtime) {
		throw toGraphqlError(
			new NotificationsError('notifications.errors.realtime-disabled'),
		);
	}
	const { userId, scope } = await guarded(() => own(ctx));
	const tenant =
		typeof scope.tenant === 'string' ? scope.tenant : scope.tenant.id;
	return { userId, scope, ...mine(service.realtime, tenant, userId) };
}

export function subscriptionResolvers(service: Service) {
	return {
		notificationAdded: {
			subscribe: async (_: unknown, __: unknown, ctx: Context) => {
				const { userId, scope, source, isMine } = await live(ctx, service);
				return liveStream(source, async (change) => {
					if (!isMine(change) || change.kind !== 'added') return SKIP;
					if (change.notificationId === null) return SKIP;
					// Read now, in the viewer's locale; a notification that is not theirs or not visible yet is dropped.
					return (
						(await service.one(scope, userId, change.notificationId)) ?? SKIP
					);
				});
			},
			resolve: (notification: unknown) => notification,
		},
		notificationUnreadCountChanged: {
			subscribe: async (_: unknown, __: unknown, ctx: Context) => {
				const { userId, scope, source, isMine } = await live(ctx, service);
				let last: number | undefined;
				const current = async () => {
					last = await service.unreadCount(scope, userId);
					return last;
				};
				return liveStream(
					source,
					async (change) => {
						if (!isMine(change)) return SKIP;
						const before = last;
						const count = await current();
						return count === before ? SKIP : count;
					},
					// The current count first: a reconnect resumes from it.
					current,
				);
			},
			resolve: (count: unknown) => count,
		},
	};
}
