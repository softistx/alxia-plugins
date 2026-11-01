import { NotificationsError } from '../errors';
import type { NotificationsMongo, NotifyScope, Service } from '../service';
import { type Context, guarded, own } from './context';

/** What the public unsubscribe mutation needs of the module's `api`. */
export interface UnsubscribeApi {
	unsubscribe(scope: NotifyScope, token: string): Promise<unknown>;
	readUnsubscribeToken(token: string): { tenant: string } | null;
}

export function mutationResolvers(service: Service, mail: UnsubscribeApi) {
	return {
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
	};
}
