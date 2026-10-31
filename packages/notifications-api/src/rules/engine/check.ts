import { BASE_TEMPLATE } from '../mail';
import type { EngineDeps } from './types';

/** Throws at start-up for a rule that cannot work, rather than at its first event. */
export function checkRules(deps: Omit<EngineDeps, 'notify'>): void {
	for (const rule of deps.rules) {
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
			rule.template !== BASE_TEMPLATE
		) {
			throw new Error(
				`notifications: rule for "${rule.event}" names the unknown mail template "${rule.template}"`,
			);
		}
	}
}
