import { defineModule } from '@alxia/modules';
import type { Tenant, TenantRegistry, TenantStatus } from '@alxia/tenancy';
import { defineCollection, id, type Mongo } from '@nxgt/mongo';
import { ObjectId } from 'mongodb';
import { z } from 'zod';

/** The core database's registry of organisations, for `perOrganization`. */
export const organizations = defineCollection({
	name: 'organizations',
	schema: z.object({
		_id: id(),
		slug: z.string(),
		name: z.string(),
		status: z
			.enum(['provisioning', 'active', 'archived'])
			.default('provisioning'),
	}),
	timestamps: true,
	softDelete: true,
	optimisticLock: true,
	actors: { type: z.string() },
	indexes: [{ key: { slug: 1 }, unique: true, name: 'organizations_slug' }],
});

/** Owns `organizations`; present in a `perOrganization` host only. */
export const organizationsModule = defineModule({
	name: 'test-host-organizations',
	coreCollections: { organizations },
});

export interface Org extends Tenant {
	readonly version: number;
}

type CoreWithOrganizations = Mongo<any>;

/** The `TenantRegistry` port over the `organizations` collection. */
export function organizationRegistry(
	core: CoreWithOrganizations,
): TenantRegistry<Org> {
	const collection = (core.db as any).organizations;
	const toOrg = (doc: {
		_id: ObjectId;
		slug: string;
		name: string;
		status: TenantStatus;
		version: number;
	}): Org => ({
		id: doc._id.toHexString(),
		slug: doc.slug,
		name: doc.name,
		status: doc.status,
		version: doc.version,
	});
	return {
		async findById(value) {
			const doc = await collection.findById(new ObjectId(value));
			return doc ? toOrg(doc) : undefined;
		},
		async findBySlug(slug) {
			const doc = await collection.findFirst({ slug });
			return doc ? toOrg(doc) : undefined;
		},
		async list({ withDeleted }) {
			return (await collection.findMany({ withDeleted })).map(toOrg);
		},
		async create(input, actor) {
			return toOrg(await collection.as(actor).create({ ...input }));
		},
		async activate(tenant, actor) {
			return toOrg(
				await collection.as(actor).update(new ObjectId(tenant.id), {
					status: 'active',
					version: (tenant as Org).version,
				}),
			);
		},
	};
}
