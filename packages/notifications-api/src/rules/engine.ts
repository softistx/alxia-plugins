import { createHash } from 'node:crypto';
import type { EventEnvelope } from '@alxia/events';
import { listUnsubscribe } from '@nxgt/mail';
import { ConflictError, type TypedCollection } from '@nxgt/mongo';
import type {
	Contact,
	NotificationRule,
	NotificationType,
	Recipients,
} from '@softistx/notifications-contracts';
import type { deliveries } from '../collections';
import { NotificationsError } from '../errors';
import { resolveChannels } from '../preferences';
import { lookup, type Params } from '../render';
import type { NotificationsMongo, NotifyInput, NotifyResult } from '../service';
import type { Texts } from '../texts';
import {
	BASE_TEMPLATE,
	baseTemplates,
	type MailJob,
	type MailsQueue,
	type MailTemplate,
} from './mail';
import { signUnsubscribeToken } from './token';

/** A rule of any payload: `rule<Payload>()` is contravariant in its functions, so only `any` accepts them all. */
export type AnyRule = NotificationRule<any>;

/** The mail half of the options, once checked. */
export interface MailConfig {
	readonly brand: string;
	readonly secret: string;
	readonly unsubscribeUrl: (token: string) => string;
	readonly mailto?: string | undefined;
	readonly templates: Readonly<Record<string, MailTemplate>>;
	readonly queue: MailsQueue;
}

export interface EngineDeps {
	readonly recipients: Recipients;
	readonly types: ReadonlyMap<string, NotificationType>;
	readonly texts: Texts;
	readonly rules: readonly AnyRule[];
	readonly mail: MailConfig | undefined;
	readonly notify: (
		scope: { tenant: string; mongo: NotificationsMongo },
		input: NotifyInput,
	) => Promise<NotifyResult>;
}

/** The handle a subscriber receives: the module's own collections. */
export interface EngineMongo extends NotificationsMongo {
	readonly db: NotificationsMongo['db'] & {
		readonly notifications_deliveries: TypedCollection<typeof deliveries>;
	};
}

export interface EngineScope {
	readonly tenant: string;
	readonly mongo: EngineMongo;
}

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

/** A param when it is a string. */
function text(params: Params, key: string): string | undefined {
	const value = params[key];
	return typeof value === 'string' ? value : undefined;
}

function hasText(texts: Texts, key: string): boolean {
	return Object.values(texts).some((entries) => `${key}.title` in entries);
}

/** The in-app input of a rule: a host text if there is one, else the params' own title and body. */
function inAppInput(
	deps: EngineDeps,
	rule: AnyRule,
	userId: string,
	eventId: string,
	params: Params,
): NotifyInput {
	const link = text(params, 'link');
	const base = {
		userId,
		type: rule.type,
		eventId,
		...(link === undefined ? {} : { link }),
	};
	for (const key of [rule.template, rule.type]) {
		if (key !== undefined && hasText(deps.texts, key)) {
			return { ...base, templateKey: key, params };
		}
	}
	const title = text(params, 'title');
	if (title !== undefined) {
		const body = text(params, 'body');
		return { ...base, title, ...(body === undefined ? {} : { body }) };
	}
	throw new NotificationsError('notifications.errors.unknown-template', {
		templateKey: rule.template ?? rule.type,
	});
}

/** Writes a delivery row; `false` when the same delivery was already logged. */
async function record(
	scope: EngineScope,
	row: Parameters<EngineMongo['db']['notifications_deliveries']['create']>[0],
): Promise<boolean> {
	try {
		await scope.mongo.db.notifications_deliveries.create(row);
		return true;
	} catch (error) {
		if (error instanceof ConflictError) return false;
		throw error;
	}
}

function jobIdOf(key: string): string {
	return createHash('sha256').update(key).digest('hex');
}

async function deliverMail(
	deps: EngineDeps,
	scope: EngineScope,
	rule: AnyRule,
	type: NotificationType,
	contact: Contact | undefined,
	userId: string,
	eventId: string,
	params: Params,
	emailOn: boolean,
): Promise<void> {
	const mail = deps.mail as MailConfig;
	const template = rule.template as string;
	const row = { userId, type: type.key, eventId, channel: 'mail' as const };
	const skip = async (
		reason: 'opted-out' | 'no-address' | 'inactive' | 'unknown-user',
	) => {
		await record(scope, {
			...row,
			status: 'skipped',
			reason,
			template,
			locale: null,
			jobId: null,
		});
	};
	if (contact === undefined) return skip('unknown-user');
	if (!contact.active) return skip('inactive');
	if (!emailOn) return skip('opted-out');
	if (contact.email === undefined || contact.email === '') {
		return skip('no-address');
	}

	const token = signUnsubscribeToken(mail.secret, {
		tenant: scope.tenant,
		userId,
		type: type.key,
	});
	const unsubscribeUrl = mail.unsubscribeUrl(token);
	const hostTemplate = mail.templates[template];
	let rendered: { subject: string; html: string; text: string };
	let locale = contact.locale;
	if (hostTemplate) {
		rendered = hostTemplate(params, {
			locale: contact.locale,
			brand: mail.brand,
			unsubscribeUrl,
		});
	} else {
		const title = text(params, 'title');
		if (title === undefined) {
			throw new NotificationsError('notifications.errors.unknown-template', {
				templateKey: template,
			});
		}
		const link = text(params, 'link');
		const variables: Record<string, string> = {
			title,
			body: text(params, 'body') ?? '',
			brand: mail.brand,
			unsubscribeUrl,
		};
		if (link !== undefined) {
			variables['link'] = link;
			variables['actionLabel'] =
				text(params, 'actionLabel') ??
				lookup(deps.texts, contact.locale, 'notifications.action.open') ??
				'Open';
		}
		const built = baseTemplates().render(
			link === undefined ? 'generic' : 'generic-action',
			variables,
			contact.locale,
		);
		rendered = built.rendered;
		locale = built.locale;
	}

	// The unique row is the lock: a redelivered event finds it and sends nothing more.
	const key = `${scope.tenant}/${type.key}/${eventId}/${userId}`;
	const jobId = jobIdOf(key);
	const first = await record(scope, {
		...row,
		status: 'queued',
		reason: null,
		template,
		locale,
		jobId,
	});
	if (!first) return;
	const job: MailJob = {
		to: contact.email,
		...rendered,
		idempotencyKey: jobId,
		tags: { notification: type.key },
		...(type.mandatory === true
			? {}
			: {
					headers: listUnsubscribe({
						url: unsubscribeUrl,
						...(mail.mailto === undefined ? {} : { mailto: mail.mailto }),
					}),
				}),
	};
	await mail.queue.add(job, { id: jobId });
}

async function applyRule(
	deps: EngineDeps,
	scope: EngineScope,
	rule: AnyRule,
	event: EventEnvelope,
): Promise<void> {
	const type = deps.types.get(rule.type) as NotificationType;
	const userIds = [
		...new Set(
			await rule.to(event, { scope: { tenant: { id: scope.tenant } } }),
		),
	];
	if (userIds.length === 0) return;
	const contacts = new Map(
		(
			await deps.recipients.contactsOf(userIds, {
				tenant: { id: scope.tenant },
			})
		).map((contact): [string, Contact] => [contact.userId, contact]),
	);
	const params: Params = rule.params ? rule.params(event) : {};
	for (const userId of userIds) {
		const contact = contacts.get(userId);
		if (contact === undefined || !contact.active) {
			if (rule.template !== undefined && deps.mail) {
				await deliverMail(
					deps,
					scope,
					rule,
					type,
					contact,
					userId,
					event.id,
					params,
					false,
				);
			}
			continue;
		}
		const stored = await scope.mongo.db.notifications_preferences.findFirst({
			userId,
			type: type.key,
		});
		const channels = resolveChannels(type, stored ?? undefined);
		const row = {
			userId,
			type: type.key,
			eventId: event.id,
			channel: 'in-app' as const,
		};
		if (channels.inApp) {
			const result = await deps.notify(
				scope,
				inAppInput(deps, rule, userId, event.id, params),
			);
			await record(scope, {
				...row,
				status: result.status,
				reason: null,
				template: null,
				locale: null,
				jobId: null,
			});
		} else {
			await record(scope, {
				...row,
				status: 'skipped',
				reason: 'opted-out',
				template: null,
				locale: null,
				jobId: null,
			});
		}
		if (rule.template !== undefined && deps.mail) {
			await deliverMail(
				deps,
				scope,
				rule,
				type,
				contact,
				userId,
				event.id,
				params,
				channels.email,
			);
		}
	}
}

/** The subscribers of a module: one handler per event type, running every rule of that type. */
export function subscribersOf(
	deps: EngineDeps,
): Record<string, (event: never, context: never) => Promise<void>> {
	const byEvent = new Map<string, AnyRule[]>();
	for (const rule of deps.rules) {
		byEvent.set(rule.event, [...(byEvent.get(rule.event) ?? []), rule]);
	}
	const handlers: Record<
		string,
		(event: never, context: never) => Promise<void>
	> = {};
	for (const [eventType, rules] of byEvent) {
		handlers[eventType] = async (event: never, context: never) => {
			const ctx = context as { tenant: string; mongo: EngineMongo };
			const scope: EngineScope = { tenant: ctx.tenant, mongo: ctx.mongo };
			for (const rule of rules) {
				await applyRule(deps, scope, rule, event as EventEnvelope);
			}
		};
	}
	return handlers;
}
