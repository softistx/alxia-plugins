import type { EventEnvelope } from '@alxia/events';
import type {
	Contact,
	NotificationType,
} from '@softistx/notifications-contracts';
import { resolveChannels } from '../../preferences';
import type { Params } from '../../render';
import { inAppInput } from './in-app';
import { deliverMail, skipMail } from './mail';
import { log } from './record';
import type { AnyRule, EngineDeps, EngineScope } from './types';

async function contactsFor(
	deps: EngineDeps,
	scope: EngineScope,
	userIds: readonly string[],
): Promise<Map<string, Contact>> {
	const found = await deps.recipients.contactsOf(userIds, {
		tenant: { id: scope.tenant },
	});
	return new Map(found.map((c): [string, Contact] => [c.userId, c]));
}

/** The in-app half for one active user. */
async function deliverInApp(
	deps: EngineDeps,
	scope: EngineScope,
	rule: AnyRule,
	userId: string,
	eventId: string,
	params: Params,
	inApp: boolean,
): Promise<void> {
	const row = { userId, type: rule.type, eventId, channel: 'in-app' as const };
	const blank = { template: null, locale: null, jobId: null };
	if (!inApp) {
		return log(scope, {
			...row,
			...blank,
			status: 'skipped',
			reason: 'opted-out',
		});
	}
	const input = inAppInput(deps.texts, rule, userId, eventId, params);
	if (input === undefined) {
		return log(scope, {
			...row,
			...blank,
			status: 'skipped',
			reason: 'no-text',
		});
	}
	const result = await deps.notify(scope, input);
	await log(scope, { ...row, ...blank, status: result.status, reason: null });
}

/** Runs one rule for one event: every recipient, in-app and mail. */
export async function applyRule(
	deps: EngineDeps,
	scope: EngineScope,
	rule: AnyRule,
	event: EventEnvelope,
): Promise<void> {
	// checkRules guarantees every rule's type is declared.
	const type = deps.types.get(rule.type) as NotificationType;
	const userIds = [
		...new Set(
			await rule.to(event, { scope: { tenant: { id: scope.tenant } } }),
		),
	];
	if (userIds.length === 0) return;
	const contacts = await contactsFor(deps, scope, userIds);
	const params: Params = rule.params ? rule.params(event) : {};
	const { mail } = deps;
	const template = rule.template;
	const wantsMail = template !== undefined && mail !== undefined;
	for (const userId of userIds) {
		const contact = contacts.get(userId);
		if (contact === undefined || !contact.active) {
			if (wantsMail) {
				const reason = contact === undefined ? 'unknown-user' : 'inactive';
				await skipMail(
					scope,
					{ userId, type: type.key, eventId: event.id, template },
					reason,
				);
			}
			continue;
		}
		const stored = await scope.mongo.db.notifications_preferences.findFirst({
			userId,
			type: type.key,
		});
		const channels = resolveChannels(type, stored ?? undefined);
		await deliverInApp(
			deps,
			scope,
			rule,
			userId,
			event.id,
			params,
			channels.inApp,
		);
		if (wantsMail) {
			await deliverMail(
				{
					scope,
					mail,
					texts: deps.texts,
					type,
					template,
					contact,
					eventId: event.id,
					params,
				},
				channels.email,
			);
		}
	}
}
