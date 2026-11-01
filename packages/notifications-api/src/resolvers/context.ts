import { type GuardContext, requireMember, requireViewer } from '@alxia/access';
import type { ModuleName } from '@alxia/modules';
import type { ModuleSource } from '@alxia/tenancy';
import { NotificationsError, toGraphqlError } from '../errors';
import type { NotificationsMongo, NotifyScope } from '../service';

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
export async function own(ctx: Context): Promise<{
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

export async function guarded<T>(run: () => Promise<T>): Promise<T> {
	try {
		return await run();
	} catch (error) {
		if (error instanceof NotificationsError) throw toGraphqlError(error);
		throw error;
	}
}
