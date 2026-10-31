import { createHash } from 'node:crypto';
import { listUnsubscribe, type Rendered } from '@nxgt/mail';
import type {
	Contact,
	NotificationType,
} from '@softistx/notifications-contracts';
import { NotificationsError } from '../../errors';
import { lookup, type Params } from '../../render';
import type { Texts } from '../../texts';
import { baseTemplates, type MailJob } from '../mail';
import { signUnsubscribeToken } from '../token';
import { record, text } from './record';
import type { EngineScope, MailConfig } from './types';

export interface MailTarget {
	readonly scope: EngineScope;
	readonly mail: MailConfig;
	readonly texts: Texts;
	readonly type: NotificationType;
	readonly template: string;
	/** An active contact: the caller has handled unknown and inactive users. */
	readonly contact: Contact;
	readonly eventId: string;
	readonly params: Params;
}

type SkipReason = 'opted-out' | 'no-address';

/** Logs that a mail was not sent, and why. */
export async function skipMail(
	scope: EngineScope,
	row: { userId: string; type: string; eventId: string; template: string },
	reason: SkipReason | 'inactive' | 'unknown-user',
): Promise<void> {
	await record(scope, {
		...row,
		channel: 'mail',
		status: 'skipped',
		reason,
		locale: null,
		jobId: null,
	});
}

function render(
	target: MailTarget,
	unsubscribeUrl: string,
): { rendered: Rendered; locale: string } {
	const { mail, params, contact, template } = target;
	const host = mail.templates[template];
	if (host) {
		const context = {
			locale: contact.locale,
			brand: mail.brand,
			unsubscribeUrl,
		};
		return { rendered: host(params, context), locale: contact.locale };
	}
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
			lookup(target.texts, contact.locale, 'notifications.action.open') ??
			'Open';
	}
	return baseTemplates().render(
		link === undefined ? 'generic' : 'generic-action',
		variables,
		contact.locale,
	);
}

/** Renders the mail, takes the delivery lock and adds the job to the host's queue. */
export async function deliverMail(
	target: MailTarget,
	emailOn: boolean,
): Promise<void> {
	const { scope, mail, type, template, contact, eventId } = target;
	const userId = contact.userId;
	const row = { userId, type: type.key, eventId, template };
	if (!emailOn) return skipMail(scope, row, 'opted-out');
	const address = contact.email;
	if (address === undefined || address === '') {
		return skipMail(scope, row, 'no-address');
	}

	const token = signUnsubscribeToken(mail.secret, {
		tenant: scope.tenant,
		userId,
		type: type.key,
	});
	const unsubscribeUrl = mail.unsubscribeUrl(token);
	const { rendered, locale } = render(target, unsubscribeUrl);

	// The unique row is the lock: a redelivered event finds it and sends nothing more.
	const jobId = createHash('sha256')
		.update(`${scope.tenant}/${type.key}/${eventId}/${userId}`)
		.digest('hex');
	const first = await record(scope, {
		...row,
		channel: 'mail',
		status: 'queued',
		reason: null,
		locale,
		jobId,
	});
	if (!first) return;
	const job: MailJob = {
		to: address,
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
