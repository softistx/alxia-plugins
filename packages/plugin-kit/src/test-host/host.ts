import { type Access, createAccess } from '@alxia/access';
import {
	createEvents,
	type EventInput,
	type Events,
	eventsModule,
} from '@alxia/events';
import {
	collectionsOf,
	coreCollectionsOf,
	defineModule,
	type Module,
	resolveModules,
	typeDefsOf,
} from '@alxia/modules';
import {
	lazyScope,
	perOrganization,
	single,
	type TenantScope,
	type TenantStore,
} from '@alxia/tenancy';
import { makeExecutableSchema } from '@graphql-tools/schema';
import { createMemoryMailer, type MemoryMailer } from '@nxgt/mail';
import { connectMongo, defineMongo, openMongo } from '@nxgt/mongo';
import { type ExecutionResult, graphql as run } from 'graphql';
import type { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { createClock, type TestClock } from './clock';
import {
	type Org,
	organizationRegistry,
	organizationsModule,
} from './organizations';
import { startReplSet } from './replset';
import { hostStubSdl } from './stub-sdl';

export type TestMode = 'perOrganization' | 'single';

/** The three generic tiers a plugin's `defaultGrants` name (plan, Q7). */
export const ROLES = ['admin', 'manager', 'member'] as const;
export type TestRole = (typeof ROLES)[number];

export interface TestUser {
	readonly id: string;
	readonly role: TestRole;
	/** Slugs of the organisations the user belongs to. Default: all of them. */
	readonly orgs?: readonly string[];
}

export interface TestHostOptions {
	readonly mode: TestMode;
	/** The plugin's module(s), and any module they depend on. */
	readonly modules: readonly Module[];
	/**
	 * Organisation slugs. `perOrganization` default `['north', 'south']`;
	 * `single` has exactly one, default `['main']`.
	 */
	readonly orgs?: readonly string[];
	/** Default: `admin`, `manager`, `member`, one user per tier, in every organisation. */
	readonly users?: readonly TestUser[];
	/** Event types the stub host module emits. Default `['host.stub.happened']`. */
	readonly hostEmits?: readonly string[];
	/**
	 * Extra SDL after the host stub, for a plugin that extends a type the host
	 * owns (not needed for `extend type Query`, the stub has it).
	 */
	readonly extraTypeDefs?: readonly string[];
	/**
	 * A replica set to share between hosts (see `startReplSet`). Without one the
	 * host starts its own and `stop()` stops it.
	 */
	readonly replSet?: MongoMemoryReplSet;
}

/**
 * What a plugin's resolvers receive as GraphQL context in the test host. A
 * real host builds the same names from its request; a plugin reads only these.
 */
export interface TestHostContext {
	readonly request: Request;
	readonly viewer: { readonly id: string } | null;
	readonly access: Access<TestRole, TestRole | undefined>;
	/** The request's tenant scope, resolved once, on first use. */
	readonly scope: () => Promise<TenantScope<any, any, Org, any>>;
	readonly tenancy: TenantStore<any, any, Org, any>;
	readonly events: Events;
	readonly mailer: MemoryMailer;
	readonly clock: TestClock;
}

export interface Caller {
	/** Organisation slug. Required in `perOrganization`, ignored in `single`. */
	readonly org?: string | undefined;
	/** A user id, or none for an anonymous request. */
	readonly user?: string | undefined;
	readonly variables?: Record<string, unknown>;
}

export interface TestHost {
	readonly mode: TestMode;
	/** The organisations, with their ids; one in `single`. */
	readonly orgs: Readonly<Record<string, Org>>;
	readonly tenancy: TenantStore<any, any, Org, any>;
	readonly events: Events;
	readonly access: Access<TestRole, TestRole | undefined>;
	readonly clock: TestClock;
	readonly mailer: MemoryMailer;
	/** Runs a GraphQL operation as `user` in `org`; GraphQL errors come back in the result. */
	graphql<Data = Record<string, unknown>>(
		operation: string,
		caller?: Caller,
	): Promise<ExecutionResult<Data>>;
	/**
	 * Emits an event of the stub host module (or any module's declared type) in
	 * `org`'s database, in its own transaction, stamped with `clock`.
	 */
	emit(org: string | undefined, event: EventInput): Promise<void>;
	/** Runs the pending events through the subscribers in this process. Returns how many. */
	drain(org?: string): Promise<number>;
	/** What the memory mailer received, oldest first. */
	sentMails(): MemoryMailer['sent'];
	/** Closes the connection; stops the replica set when the host started it. */
	stop(): Promise<void>;
}

let hosts = 0;

const DEFAULT_ORGS = {
	perOrganization: ['north', 'south'],
	single: ['main'],
} as const;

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

	const ownReplSet = options.replSet === undefined;
	const replSet = options.replSet ?? (await startReplSet());
	const unique = `th${Date.now().toString(36)}${++hosts}`;

	const hostStub = defineModule({
		name: 'host',
		emits: options.hostEmits ?? ['host.stub.happened'],
	});
	const registered: Module[] = [
		eventsModule,
		...(mode === 'perOrganization' ? [organizationsModule] : []),
		hostStub,
		...options.modules,
	];
	const modules = resolveModules(registered as never) as readonly Module[];

	const { client, close } = await connectMongo(replSet.getUri(), {
		appName: 'plugin-kit-test-host',
	});
	const collections = collectionsOf(modules as never) as never;
	const coreCollections = coreCollectionsOf(modules as never) as never;

	const roleIn = (slug: string, userId: string): TestRole | null => {
		const user = users.find((u) => u.id === userId);
		if (!user || (user.orgs && !user.orgs.includes(slug))) return null;
		return user.role;
	};

	let tenancy: TenantStore<any, any, Org, any>;
	if (mode === 'perOrganization') {
		const core = await openMongo(
			defineMongo({
				client,
				database: `${unique}_core`,
				collections: coreCollections,
				autoSync: true,
			}),
		);
		const registry = organizationRegistry(core as never);
		tenancy = perOrganization({
			core,
			registry,
			modules: modules as never,
			database: `${unique}_org_`,
			configure: (database: string) =>
				defineMongo({ client, database, collections }),
			// The member is the role; the registry knows the slug.
			membership: async (tenantId: string, accountId: string) => {
				const org = await registry.findById(tenantId);
				return org ? roleIn(org.slug, accountId) : null;
			},
		}) as never;
		await tenancy.sync();
		for (const slug of slugs) {
			await tenancy.provision({ slug, name: slug }, 'test-host');
		}
	} else {
		const mongo = await openMongo(
			defineMongo({
				client,
				database: `${unique}_single`,
				collections: {
					...(collections as object),
					...(coreCollections as object),
				},
				autoSync: true,
			}),
		);
		const [slug] = slugs as [string];
		tenancy = single({
			mongo,
			modules: modules as never,
			tenant: { id: slug, slug, name: slug, version: 1 } as never,
		}) as never;
		await tenancy.sync();
		await tenancy.migrate({ kind: 'apply', dryRun: false });
	}

	const orgs: Record<string, Org> = {};
	for (const slug of slugs) {
		const org = await tenancy.resolve(slug);
		if (!org) throw new Error(`organisation "${slug}" did not provision`);
		orgs[slug] = org;
	}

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

	const events = createEvents({ store: tenancy as never });
	const clock = createClock();
	const mailer = createMemoryMailer();

	const resolvers: Record<string, Record<string, unknown>> = {};
	for (const module of modules) {
		for (const [type, fields] of Object.entries(module.resolvers ?? {})) {
			resolvers[type] = { ...resolvers[type], ...(fields as object) };
		}
	}
	const schema = makeExecutableSchema({
		typeDefs: [
			hostStubSdl,
			...(options.extraTypeDefs ?? []),
			...typeDefsOf(modules as never),
		],
		resolvers: resolvers as never,
	});

	const orgOf = (slug: string | undefined): Org => {
		const key = slug ?? (mode === 'single' ? (slugs[0] as string) : undefined);
		const org = key === undefined ? undefined : orgs[key];
		if (!org) {
			throw new Error(
				`unknown organisation "${slug}"; this host has: ${slugs.join(', ')}`,
			);
		}
		return org;
	};

	return {
		mode,
		orgs,
		tenancy,
		events,
		access,
		clock,
		mailer,
		async graphql(operation, caller = {}) {
			const org = orgOf(caller.org);
			const viewer = caller.user ? { id: caller.user } : null;
			const request = new Request('http://test-host.local/graphql', {
				method: 'POST',
				headers:
					mode === 'perOrganization' ? { 'x-organization-id': org.slug } : {},
			});
			const context: TestHostContext = {
				request,
				viewer,
				access,
				scope: lazyScope(tenancy as never, request, viewer) as never,
				tenancy,
				events,
				mailer,
				clock,
			};
			return (await run({
				schema,
				source: operation,
				contextValue: context,
				variableValues: caller.variables ?? {},
			})) as never;
		},
		async emit(org, event) {
			const tenant = orgOf(org);
			const mongo = await tenancy.databaseOf(tenant);
			await mongo.transaction(async (tx) => {
				await events.emit(
					{ tenant, mongo: tx },
					{ occurredAt: clock.now(), ...event },
				);
			});
		},
		drain: (org) => events.drain(org === undefined ? undefined : orgOf(org)),
		sentMails: () => mailer.sent,
		async stop() {
			await tenancy.close();
			await close();
			if (ownReplSet) await replSet.stop();
		},
	};
}
