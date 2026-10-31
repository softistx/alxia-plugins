import type { Access } from '@alxia/access';
import type { EventInput, Events } from '@alxia/events';
import type { Module } from '@alxia/modules';
import type { TenantScope, TenantStore } from '@alxia/tenancy';
import type { MemoryMailer } from '@nxgt/mail';
import type { ExecutionResult } from 'graphql';
import type { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import type { TestClock } from './clock';
import type { Org } from './organizations';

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
	 * Starts a subscription as `user` in `org`: the stream of results, or one
	 * result when the operation is refused before it starts (check
	 * `Symbol.asyncIterator in result`). Call `return()` on the stream to end it.
	 */
	subscribe(
		operation: string,
		caller?: Caller,
	): Promise<AsyncIterableIterator<ExecutionResult> | ExecutionResult>;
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
