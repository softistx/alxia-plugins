import type { EventEnvelope } from '@alxia/events';
import { applyRule } from './apply';
import type { AnyRule, EngineDeps, EngineMongo, EngineScope } from './types';

export { checkRules } from './check';
export type {
	AnyRule,
	EngineDeps,
	EngineMongo,
	EngineScope,
	MailConfig,
} from './types';

type Subscriber = (event: never, context: never) => Promise<void>;

/** The subscribers of a module: one handler per event type, running every rule of that type. */
export function subscribersOf(deps: EngineDeps): Record<string, Subscriber> {
	const byEvent = new Map<string, AnyRule[]>();
	for (const rule of deps.rules) {
		byEvent.set(rule.event, [...(byEvent.get(rule.event) ?? []), rule]);
	}
	const handlers: Record<string, Subscriber> = {};
	for (const [eventType, rules] of byEvent) {
		handlers[eventType] = async (event, context) => {
			const ctx = context as { tenant: string; mongo: EngineMongo };
			const scope: EngineScope = { tenant: ctx.tenant, mongo: ctx.mongo };
			for (const rule of rules) {
				await applyRule(deps, scope, rule, event as EventEnvelope);
			}
		};
	}
	return handlers;
}
