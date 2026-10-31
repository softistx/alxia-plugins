import type { Module } from '@alxia/modules';
import { collectionsOf, coreCollectionsOf } from '@alxia/modules';
import {
	perOrganization,
	single,
	type TenantScope,
	type TenantStore,
} from '@alxia/tenancy';
import { defineMongo, openMongo } from '@nxgt/mongo';
import type { MongoClient } from 'mongodb';
import { type Org, organizationRegistry } from './organizations';
import type { TestMode, TestRole } from './types';

export interface TenancyInput {
	readonly mode: TestMode;
	readonly slugs: readonly string[];
	readonly modules: readonly Module[];
	readonly client: MongoClient;
	/** Prefix that keeps this host's databases apart from another host's. */
	readonly unique: string;
	/** The role a user holds in an organisation, `null` for a non-member. */
	readonly roleIn: (slug: string, userId: string) => TestRole | null;
}

// The kernel's collection generics (`C`, `K`) follow the modules' registry,
// which is data in a generic harness, so `unknown` does not fit them (the
// events and mongo types read their members). The `any` stays in these two
// aliases and nowhere else; the membership type is `unknown`.
export type AnyStore = TenantStore<any, any, Org, unknown>;
export type AnyScope = TenantScope<any, any, Org, unknown>;

/**
 * Opens the tenant store of the mode, syncs it and provisions the
 * organisations (`perOrganization`) or migrates the one database (`single`).
 */
export async function openTenancy(input: TenancyInput): Promise<AnyStore> {
	// Safe: the registry's literal types are not known to a generic harness.
	const collections = collectionsOf(input.modules as never) as object;
	const coreCollections = coreCollectionsOf(input.modules as never) as object;
	const { client, unique, slugs, modules } = input;

	if (input.mode === 'perOrganization') {
		const core = await openMongo(
			defineMongo({
				client,
				database: `${unique}_core`,
				collections: coreCollections as never,
				autoSync: true,
			}),
		);
		const registry = organizationRegistry(core);
		// Safe: the options are valid for the store; only the generics are erased.
		const store = perOrganization({
			core,
			registry,
			modules: modules as never,
			database: `${unique}_org_`,
			configure: (database: string) =>
				defineMongo({ client, database, collections: collections as never }),
			// The member is the role; the registry knows the slug.
			membership: async (tenantId: string, accountId: string) => {
				const org = await registry.findById(tenantId);
				return org ? input.roleIn(org.slug, accountId) : null;
			},
		}) as unknown as AnyStore;
		await store.sync();
		for (const slug of slugs) {
			await store.provision({ slug, name: slug }, 'test-host');
		}
		return store;
	}

	const mongo = await openMongo(
		defineMongo({
			client,
			database: `${unique}_single`,
			collections: { ...collections, ...coreCollections } as never,
			autoSync: true,
		}),
	);
	const [slug] = slugs as [string];
	// Safe: as above.
	const store = single({
		mongo,
		modules: modules as never,
		tenant: { id: slug, slug, name: slug, version: 1 } as never,
	}) as unknown as AnyStore;
	await store.sync();
	await store.migrate({ kind: 'apply', dryRun: false });
	return store;
}
