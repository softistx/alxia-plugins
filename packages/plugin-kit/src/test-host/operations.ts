import type { EventInput } from '@alxia/events';
import { lazyScope } from '@alxia/tenancy';
import type { GraphQLSchema } from 'graphql';
import {
	type ExecutionResult,
	parse,
	graphql as run,
	subscribe,
} from 'graphql';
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

/** The request context a caller's operation runs with. */
function contextOf(parts: HostParts, caller: Caller): TestHostContext {
	const org = orgOf(parts, caller.org);
	const viewer = caller.user ? { id: caller.user } : null;
	const request = new Request('http://test-host.local/graphql', {
		method: 'POST',
		headers:
			parts.mode === 'perOrganization' ? { 'x-organization-id': org.slug } : {},
	});
	return {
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
}

/** Runs an operation as a caller; GraphQL errors come back in the result. */
export function callGraphql(
	parts: HostParts,
	operation: string,
	caller: Caller = {},
): Promise<ExecutionResult> {
	return run({
		schema: parts.schema,
		source: operation,
		contextValue: contextOf(parts, caller),
		variableValues: caller.variables ?? {},
	});
}

/**
 * Starts a subscription as a caller: the stream of results, or the single
 * result when the operation is refused before it starts (an error in
 * `subscribe`, a guard).
 */
export function callSubscribe(
	parts: HostParts,
	operation: string,
	caller: Caller = {},
): Promise<AsyncIterableIterator<ExecutionResult> | ExecutionResult> {
	return subscribe({
		schema: parts.schema,
		document: parse(operation),
		contextValue: contextOf(parts, caller),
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
			{ tenant, mongo: tx },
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
