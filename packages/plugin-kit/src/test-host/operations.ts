import type { EventInput, EventsMongo } from '@alxia/events';
import { lazyScope } from '@alxia/tenancy';
import type { GraphQLSchema } from 'graphql';
import { type ExecutionResult, graphql as run } from 'graphql';
import type { Org } from './organizations';
import type { AnyStore } from './tenancy';
import type { Caller, TestHost, TestHostContext, TestMode } from './types';

/** Everything the host's operations need, as data. */
export interface HostParts
	extends Pick<
		TestHost,
		'tenancy' | 'events' | 'access' | 'clock' | 'mailer' | 'orgs'
	> {
	readonly mode: TestMode;
	readonly slugs: readonly string[];
	readonly schema: GraphQLSchema;
}

/** The organisation a slug names; the only one in `single`. */
export function orgOf(parts: HostParts, slug: string | undefined): Org {
	const key =
		slug ?? (parts.mode === 'single' ? (parts.slugs[0] as string) : undefined);
	const org = key === undefined ? undefined : parts.orgs[key];
	if (!org) {
		throw new Error(
			`unknown organisation "${slug}"; this host has: ${parts.slugs.join(', ')}`,
		);
	}
	return org;
}

/** Runs an operation as a caller; GraphQL errors come back in the result. */
export async function callGraphql(
	parts: HostParts,
	operation: string,
	caller: Caller = {},
): Promise<ExecutionResult> {
	const org = orgOf(parts, caller.org);
	const viewer = caller.user ? { id: caller.user } : null;
	const request = new Request('http://test-host.local/graphql', {
		method: 'POST',
		headers:
			parts.mode === 'perOrganization' ? { 'x-organization-id': org.slug } : {},
	});
	const context: TestHostContext = {
		request,
		viewer,
		access: parts.access,
		// Safe: the store is the one the host built; lazyScope only reads it.
		scope: lazyScope(
			parts.tenancy as AnyStore as never,
			request,
			viewer,
		) as never,
		tenancy: parts.tenancy,
		events: parts.events,
		mailer: parts.mailer,
		clock: parts.clock,
	};
	return run({
		schema: parts.schema,
		source: operation,
		contextValue: context,
		variableValues: caller.variables ?? {},
	});
}

/** Writes an event in the organisation's own transaction, stamped by the clock. */
export async function emitEvent(
	parts: HostParts,
	slug: string | undefined,
	event: EventInput,
): Promise<void> {
	const tenant = orgOf(parts, slug);
	const mongo = await parts.tenancy.databaseOf(tenant);
	await mongo.transaction(async (tx) => {
		await parts.events.emit(
			// Temporary, until @nxgt/mongo#316: the harness store is typed loosely, so `tx`
			// is `Mongo<any>`, which @nxgt/mongo 0.25.1 no longer assigns to `EventsMongo`.
			{ tenant, mongo: tx as unknown as EventsMongo },
			{ occurredAt: parts.clock.now(), ...event },
		);
	});
}

export function drainEvents(
	parts: HostParts,
	slug: string | undefined,
): Promise<number> {
	return parts.events.drain(
		slug === undefined ? undefined : orgOf(parts, slug),
	);
}
