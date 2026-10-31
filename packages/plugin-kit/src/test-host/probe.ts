import { requirePermission } from '@alxia/access';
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
				const { mongo } = ctx.tenancy.forModule(
					scope as never,
					'probe' as never,
				) as any;
				return (await mongo.db.probe_items.findMany({})).map(
					(item: { text: string }) => item.text,
				);
			},
		},
		Mutation: {
			async probeAdd(_: unknown, args: { text: string }, ctx: TestHostContext) {
				const scope = await requirePermission(ctx as never, 'probe:manage');
				const { mongo } = ctx.tenancy.forModule(
					scope as never,
					'probe' as never,
				) as any;
				await mongo.db.probe_items.create({ text: args.text });
				return true;
			},
		},
	},
	emits: ['probe.item.seen'],
	subscribers: {
		'host.stub.happened': async (event: any, context: any) => {
			await context.mongo.db.probe_items.create({
				text: `event:${event.payload.label}`,
			});
		},
	},
});
