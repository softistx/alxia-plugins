import { NOTIFICATION_CREATED } from '@softistx/notifications-contracts';
import { GENERIC_MAIL } from '../mail';
import type { EngineDeps } from './types';

/** Throws at start-up for a rule that cannot work, rather than at its first event. */
export function checkRules(deps: Omit<EngineDeps, 'notify'>): void {
	const seen = new Set<string>();
	for (const rule of deps.rules) {
		if (rule.event === NOTIFICATION_CREATED) {
			throw new Error(
				`notifications: a rule on "${NOTIFICATION_CREATED}" would notify about its own notifications, without end`,
			);
		}
		// Two rules of one event and type would notify the same user twice with one event id.
		const pair = JSON.stringify([rule.event, rule.type]);
		if (seen.has(pair)) {
			throw new Error(
				`notifications: two rules for "${rule.event}" name the same event and type "${rule.type}": make one rule, or give the second its own type`,
			);
		}
		seen.add(pair);
		if (!deps.types.has(rule.type)) {
			throw new Error(
				`notifications: rule for "${rule.event}" names the unknown type "${rule.type}"`,
			);
		}
		if (rule.template === undefined) continue;
		if (deps.mail === undefined) {
			throw new Error(
				`notifications: rule for "${rule.event}" sends mail (template "${rule.template}") but the module has no \`mail\` option and \`ports.mails\``,
			);
		}
		if (
			deps.mail.templates[rule.template] === undefined &&
			rule.template !== GENERIC_MAIL
		) {
			throw new Error(
				`notifications: rule for "${rule.event}" names the unknown mail template "${rule.template}"`,
			);
		}
	}
}
