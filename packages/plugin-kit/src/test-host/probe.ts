import { requirePermission } from '@alxia/access';
import type { EventEnvelope } from '@alxia/events';
import { defineModule } from '@alxia/modules';
import { defineCollection, id } from '@nxgt/mongo';
import { z } from 'zod';
import type { TestHostContext } from './host';

/**
 * A minimal plugin module the test host's own specs run on: one tenant
 * collection, a query and a mutation behind permissions, and a subscriber to
 * the stub host's event. It stands in for a real plugin; it is not exported.
 */
export const probeItems = defineCollection({
	name: 'probe_items',
	schema: z.object({ _id: id(), text: z.string().min(1) }),
	timestamps: true,
	actors: { type: z.string() },
});

/** The one collection handle this module's code uses, spelled out. */
interface ProbeMongo {
	db: {
		probe_items: {
			create(doc: { text: string }): Promise<unknown>;
			findMany(filter: object): Promise<Array<{ text: string }>>;
		};
	};
}

/** The module's handles from a scope. */
function handles(ctx: TestHostContext, scope: unknown) {
	// Safe: the module is in the registry; the scope comes from the guard.
	return ctx.tenancy.forModule(scope as never, 'probe' as never) as unknown as {
		mongo: ProbeMongo;
	};
}

export const probeModule = defineModule({
	name: 'probe',
	dependsOn: ['host'],
	collections: { probe_items: probeItems },
	permissions: ['probe:read', 'probe:manage'],
	defaultGrants: {
		manager: ['probe:read', 'probe:manage'],
		member: ['probe:read'],
	},
	typeDefs: [
		`extend type Query { probeItems: [String!]! }
extend type Mutation { probeAdd(text: String!): Boolean! }`,
	],
	resolvers: {
		Query: {
			async probeItems(_: unknown, __: unknown, ctx: TestHostContext) {
				const scope = await requirePermission(ctx as never, 'probe:read');
				const { mongo } = handles(ctx, scope);
				return (await mongo.db.probe_items.findMany({})).map(
					(item) => item.text,
				);
			},
		},
		Mutation: {
			async probeAdd(_: unknown, args: { text: string }, ctx: TestHostContext) {
				const scope = await requirePermission(ctx as never, 'probe:manage');
				const { mongo } = handles(ctx, scope);
				await mongo.db.probe_items.create({ text: args.text });
				return true;
			},
		},
	},
	emits: ['probe.item.seen'],
	subscribers: {
		'host.stub.happened': async (
			event: EventEnvelope,
			// Safe: the registry is not registered, so the context's narrowed mongo is
			// spelled out as the one handle the subscriber uses.
			context: { mongo: ProbeMongo },
		) => {
			const { label } = event.payload as { label: string };
			await context.mongo.db.probe_items.create({ text: `event:${label}` });
		},
	},
});
