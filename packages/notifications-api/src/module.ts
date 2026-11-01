import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { defineModule } from '@alxia/modules';
import {
	NOTIFICATION_CREATED,
	type NotificationRule,
	type NotificationType,
	type Recipients,
} from '@softistx/notifications-contracts';
import { deliveries, items, preferences } from './collections';
import { CODES } from './errors';
import { migrations } from './migrations';
import { announceCreated, type RealtimeChannel } from './realtime';
import { createResolvers } from './resolvers';
import {
	DEFAULT_ROLES,
	defaultGrantsFor,
	PERMISSIONS,
	type RoleTiers,
} from './roles';
import { checkRules, type MailConfig, subscribersOf } from './rules/engine';
import type { MailsQueue, MailTemplate } from './rules/mail';
import {
	checkSecret,
	type UnsubscribeClaims,
	verifyUnsubscribeToken,
} from './rules/token';
import { unsubscribe } from './rules/unsubscribe';
import {
	createService,
	type NotifyInput,
	type NotifyResult,
	type NotifyScope,
} from './service';
import type { EventsEmitter } from './service/types';
import { mergeTexts, type Texts } from './texts';

export interface NotificationsOptions {
	readonly ports: {
		readonly recipients: Recipients;
		/**
		 * The host's `mails` queue (a bound `@nxgt/redis` queue of `mailJob`, or
		 * anything with `add(job, { id })`). Required when a rule has a
		 * `template`. The host runs the worker: `sendMailJob(mailer, job.data)`.
		 */
		readonly mails?: MailsQueue;
		/**
		 * The bound `notificationsChanged` channel of `notificationsChannels`
		 * (`redis.channels.notificationsChanged`, or the one of `localChannels`
		 * for one process). Without it the subscriptions answer
		 * `notifications.errors.realtime-disabled`. Needs `events`, and the
		 * host's relay and `events.notifications` queue to deliver.
		 */
		readonly realtime?: RealtimeChannel;
	};
	/**
	 * The host's event bus (`createEvents(...)`), as a function because it is
	 * built from the registry that holds this module: `() => events`. With it,
	 * `notify` emits `notifications.notification.created` in the transaction of
	 * the write.
	 */
	readonly events?: () => EventsEmitter;
	/** The notification types of the host. */
	readonly types?: readonly NotificationType[];
	/**
	 * Rules turn host events into notifications: each becomes a subscriber of
	 * its event (the host must declare the event in some module's `emits`).
	 * Checked when the module is built: an unknown type or mail template, or a
	 * rule with a `template` but no `mail` option and `ports.mails`, throws.
	 */
	readonly rules?: readonly NotificationRule[];
	/** Mail: needed by rules with a `template`, and by the unsubscribe links. */
	readonly mail?: MailOptions;
	/**
	 * The host's texts per locale: `<templateKey>.title` and `.body` with
	 * `{{param}}` placeholders, and `notifications.types.<key>` labels. They win
	 * over the plugin's own for the same key.
	 */
	readonly texts?: Texts;
	/**
	 * The host role names behind each generic tier (plan, Q7). Default: roles
	 * named `admin`, `manager` and `member`.
	 */
	readonly roles?: RoleTiers;
	/** The clock, for `readAt`. Default `new Date()`. */
	readonly now?: () => Date;
}

export interface MailOptions {
	/** The name shown in the base templates' footer. */
	readonly brand: string;
	readonly unsubscribe: {
		/** Signs the unsubscribe tokens; at least 32 characters. Keep it in the host's secrets: changing it invalidates old links. */
		readonly secret: string;
		/** The public one-click URL for a token, `https:` (RFC 8058): the host's endpoint calls `api.unsubscribe`. */
		readonly url: (token: string) => string;
		/** An address that unsubscribes whoever writes to it, for clients that only send mail. */
		readonly mailto?: string;
	};
	/**
	 * The host's mail templates by name: typed functions
	 * `(params, { locale, brand, unsubscribeUrl }) => { subject, html, text }`.
	 * The name `generic` is the plugin's own (title, body, optional link), used
	 * when the host defines none.
	 */
	readonly templates?: Readonly<Record<string, MailTemplate>>;
}

/** The surface other modules reach through `api`, when they list `notifications` in `dependsOn`. */
export interface NotificationsApi {
	/**
	 * Creates an in-app notification for one user, once per `{userId, type,
	 * eventId}`: a second call for the same triple returns `duplicate` and
	 * writes nothing. Honours the user's in-app preference (`muted`), except
	 * for mandatory types.
	 */
	notify(scope: NotifyScope, input: NotifyInput): Promise<NotifyResult>;
	/**
	 * Verifies an unsubscribe token and switches the e-mail channel of its
	 * type off for its user (the in-app channel is left alone). For the host's
	 * public one-click endpoint; throws a `NotificationsError`
	 * (`invalid-unsubscribe`, or `mandatory-type`) for a bad token.
	 */
	unsubscribe(scope: NotifyScope, token: string): Promise<UnsubscribeClaims>;
	/** The claims of a token this module signed (to find the tenant before opening its scope), or `null`. */
	readUnsubscribeToken(token: string): UnsubscribeClaims | null;
}

function sdl(): string {
	const path = createRequire(import.meta.url).resolve(
		'@softistx/notifications-contracts/schema/notifications.graphqls',
	);
	return readFileSync(path, 'utf8');
}

/**
 * The notifications module: the viewer's in-app feed, unread count and
 * preferences, and `api.notify` for other modules.
 */
export function notificationsModule(options: NotificationsOptions) {
	const texts = mergeTexts(options.texts);
	if (options.ports.realtime && !options.events) {
		throw new Error(
			'notifications: ports.realtime needs the events option: the live subscriptions are fed by notifications.notification.created',
		);
	}
	const service = createService({
		recipients: options.ports.recipients,
		events: options.events,
		realtime: options.ports.realtime,
		types: options.types ?? [],
		texts,
		now: options.now ?? (() => new Date()),
	});
	const secret = options.mail?.unsubscribe.secret;
	if (secret !== undefined) checkSecret(secret);
	const types = new Map((options.types ?? []).map((type) => [type.key, type]));
	const queue = options.ports.mails;
	const mail: MailConfig | undefined =
		options.mail && queue
			? {
					brand: options.mail.brand,
					secret: options.mail.unsubscribe.secret,
					unsubscribeUrl: options.mail.unsubscribe.url,
					mailto: options.mail.unsubscribe.mailto,
					templates: options.mail.templates ?? {},
					queue,
				}
			: undefined;
	const rules = options.rules ?? [];
	const engine = {
		recipients: options.ports.recipients,
		types,
		texts,
		rules,
		mail,
	};
	checkRules(engine);
	const api: NotificationsApi = {
		notify: service.notify,
		unsubscribe: (scope, token) => unsubscribe(secret, types, scope, token),
		readUnsubscribeToken: (token) =>
			secret === undefined ? null : verifyUnsubscribeToken(secret, token),
	};
	const subscribers: Record<string, (event: never, context: never) => unknown> =
		{
			...subscribersOf({ ...engine, notify: service.notify }),
			...(options.ports.realtime
				? { [NOTIFICATION_CREATED]: announceCreated(options.ports.realtime) }
				: {}),
		};
	return defineModule({
		name: 'notifications',
		collections: {
			notifications_items: items,
			notifications_preferences: preferences,
			notifications_deliveries: deliveries,
		},
		typeDefs: [sdl()],
		resolvers: createResolvers(service, api),
		permissions: PERMISSIONS,
		defaultGrants: defaultGrantsFor(options.roles ?? DEFAULT_ROLES),
		codes: CODES,
		texts,
		migrations,
		emits: [NOTIFICATION_CREATED],
		subscribers,
		api,
	});
}
