import { type GuardContext, requireMember, requireViewer } from '@alxia/access';
import type { ModuleName } from '@alxia/modules';
import type { ModuleSource } from '@alxia/tenancy';
import { NotificationsError, toGraphqlError } from './errors';
import type { NotificationsMongo, NotifyScope, Service } from './service';

/** What the resolvers read from the GraphQL context: the names the test host and a real host share. */
export interface Context
	extends GuardContext<
		ModuleSource<unknown, unknown> & { tenant: { id: string }; member: unknown }
	> {
	readonly tenancy: {
		// Loose on purpose: the host's store is generic over its tenant and core types.
		readonly core: unknown;
		databaseOf(tenant: string): Promise<unknown>;
		forModule(
			source: ModuleSource<unknown, unknown>,
			name: ModuleName,
		): { mongo: unknown };
	};
}

/**
 * The viewer's own scope. The feed is the viewer's only: no resolver takes a
 * user id, and every service call is keyed on the viewer's id, so no grant is
 * involved (plan, Q7).
 */
async function own(ctx: Context): Promise<{
	userId: string;
	scope: NotifyScope;
}> {
	const scope = await requireMember(ctx);
	const viewer = requireViewer(ctx);
	const { mongo } = ctx.tenancy.forModule(scope, 'notifications');
	return {
		userId: viewer.id,
		scope: { tenant: scope.tenant, mongo: mongo as NotificationsMongo },
	};
}

async function guarded<T>(run: () => Promise<T>): Promise<T> {
	try {
		return await run();
	} catch (error) {
		if (error instanceof NotificationsError) throw toGraphqlError(error);
		throw error;
	}
}

/** What the public unsubscribe mutation needs of the module's `api`. */
export interface UnsubscribeApi {
	unsubscribe(scope: NotifyScope, token: string): Promise<unknown>;
	readUnsubscribeToken(token: string): { tenant: string } | null;
}

export function createResolvers(service: Service, mail: UnsubscribeApi) {
	return {
		Query: {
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
		},
		Mutation: {
			markNotificationsRead: (
				_: unknown,
				args: { ids: string[] },
				ctx: Context,
			) =>
				guarded(async () => {
					const { userId, scope } = await own(ctx);
					return service.markRead(scope, userId, args.ids);
				}),
			markAllNotificationsRead: (_: unknown, __: unknown, ctx: Context) =>
				guarded(async () => {
					const { userId, scope } = await own(ctx);
					return service.markAllRead(scope, userId);
				}),
			// Public: the signed token is the credential and names the tenant,
			// so no viewer, membership or tenant header is read.
			unsubscribeNotifications: (
				_: unknown,
				args: { token: string },
				ctx: Context,
			) =>
				guarded(async () => {
					const claims = mail.readUnsubscribeToken(args.token);
					if (claims === null) {
						throw new NotificationsError(
							'notifications.errors.invalid-unsubscribe',
						);
					}
					// An unknown or deleted tenant is the same refusal as a bad token.
					const database = await ctx.tenancy
						.databaseOf(claims.tenant)
						.catch(() => null);
					if (database === null) {
						throw new NotificationsError(
							'notifications.errors.invalid-unsubscribe',
						);
					}
					const { mongo } = ctx.tenancy.forModule(
						{
							// Cast: Context types the tenancy loosely (any host's store), `forModule` wants its own Mongo types.
							mongo: database as never,
							// Cast: same reason.
							core: ctx.tenancy.core as never,
						},
						'notifications',
					);
					await mail.unsubscribe(
						{ tenant: claims.tenant, mongo: mongo as NotificationsMongo },
						args.token,
					);
					return true;
				}),
			setNotificationPreference: (
				_: unknown,
				args: { input: { type: string; inApp: boolean; email: boolean } },
				ctx: Context,
			) =>
				guarded(async () => {
					const { userId, scope } = await own(ctx);
					return service.setPreference(scope, userId, args.input);
				}),
		},
	};
}
