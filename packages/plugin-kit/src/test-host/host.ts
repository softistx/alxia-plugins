import { type Access, createAccess } from '@alxia/access';
import { createEvents, eventsModule } from '@alxia/events';
import { defineModule, type Module, resolveModules } from '@alxia/modules';
import { createMemoryMailer } from '@nxgt/mail';
import { connectMongo } from '@nxgt/mongo';
import { createClock } from './clock';
import {
	callGraphql,
	callSubscribe,
	drainEvents,
	emitEvent,
	type HostParts,
} from './operations';
import { type Org, organizationsModule } from './organizations';
import { startReplSet } from './replset';
import { buildSchema } from './schema';
import { openTenancy } from './tenancy';
import {
	ROLES,
	type TestHost,
	type TestHostOptions,
	type TestRole,
	type TestUser,
} from './types';

export {
	type Caller,
	ROLES,
	type TestHost,
	type TestHostContext,
	type TestHostOptions,
	type TestMode,
	type TestRole,
	type TestUser,
} from './types';

let hosts = 0;

const DEFAULT_ORGS = {
	perOrganization: ['north', 'south'],
	single: ['main'],
} as const;

/** The kernel registry, the stub `host` module and the plugin's modules, in order. */
function registry(options: TestHostOptions): readonly Module[] {
	const hostStub = defineModule({
		name: 'host',
		emits: options.hostEmits ?? ['host.stub.happened'],
	});
	const registered: Module[] = [
		eventsModule,
		...(options.mode === 'perOrganization' ? [organizationsModule] : []),
		hostStub,
		...options.modules,
	];
	// Safe: the list is checked by resolveModules; its literal types are erased.
	return resolveModules(registered as never) as readonly Module[];
}

/**
 * Boots a plugin in-process: an in-memory single-node replica set, a fake
 * tenancy over `@alxia/tenancy` in either mode, the kernel registry (events,
 * and the organisations registry in `perOrganization`), a stub host module and
 * the plugin's modules, with a GraphQL schema built from their SDL.
 */
export async function createTestHost(
	options: TestHostOptions,
): Promise<TestHost> {
	const { mode } = options;
	const slugs = options.orgs ?? DEFAULT_ORGS[mode];
	if (mode === 'single' && slugs.length !== 1) {
		throw new Error('a single-tenant test host has exactly one organisation');
	}
	const users: readonly TestUser[] =
		options.users ?? ROLES.map((role) => ({ id: role, role }));
	const roleIn = (slug: string, userId: string): TestRole | null => {
		const user = users.find((u) => u.id === userId);
		if (!user || (user.orgs && !user.orgs.includes(slug))) return null;
		return user.role;
	};

	const ownReplSet = options.replSet === undefined;
	const replSet = options.replSet ?? (await startReplSet());
	const modules = registry(options);
	const { client, close } = await connectMongo(replSet.getUri(), {
		appName: 'plugin-kit-test-host',
	});
	const tenancy = await openTenancy({
		mode,
		slugs,
		modules,
		client,
		unique: `th${Date.now().toString(36)}${++hosts}`,
		roleIn,
	});

	const orgs: Record<string, Org> = {};
	for (const slug of slugs) {
		const org = await tenancy.resolve(slug);
		if (!org) throw new Error(`organisation "${slug}" did not provision`);
		orgs[slug] = org;
	}

	// Safe: roles are the three tiers; the member type follows the mode.
	const access = createAccess(modules as never, {
		roles: ROLES,
		all: 'admin',
		// `perOrganization`: the member is the role. `single`: no membership, the
		// role is the viewer's own.
		roleOf: (member: unknown, viewer: { id: string }) =>
			mode === 'single'
				? roleIn(slugs[0] as string, viewer.id)
				: (member as TestRole | null),
	}) as unknown as Access<TestRole, TestRole | undefined>;

	const parts: HostParts = {
		mode,
		slugs,
		orgs,
		tenancy,
		// Safe: the store is the one the bus is built over.
		events: createEvents({ store: tenancy as never }),
		access,
		clock: createClock(),
		mailer: createMemoryMailer(),
		schema: buildSchema(modules, options.extraTypeDefs),
	};

	return {
		...parts,
		// Safe: the result's data is the caller's to type.
		graphql: (operation, caller) =>
			callGraphql(parts, operation, caller) as never,
		subscribe: (operation, caller) => callSubscribe(parts, operation, caller),
		emit: (org, event) => emitEvent(parts, org, event),
		drain: (org) => drainEvents(parts, org),
		sentMails: () => parts.mailer.sent,
		async stop() {
			await tenancy.close();
			await close();
			if (ownReplSet) await replSet.stop();
		},
	};
}
