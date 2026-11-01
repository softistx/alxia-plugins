import type { EventEnvelope } from '@alxia/events';
import type { RecipientsScope } from './ports';

/** The channels a notification can use. */
export interface NotificationChannels {
	readonly inApp: boolean;
	readonly email: boolean;
}

/**
 * A kind of notification the host declares, for example `invoice-overdue`.
 * The user's preferences are kept per type.
 */
export interface NotificationType {
	/** Unique, lower case, `-` separated. */
	readonly key: string;
	/** The channels used until the user chooses. */
	readonly defaults: NotificationChannels;
	/** Cannot be switched off: the channels in `defaults` always apply. */
	readonly mandatory?: boolean;
	/** The translation key of the label shown in the preferences. Default `notifications.types.<key>`. */
	readonly labelKey?: string;
}

/** What a rule's functions are handed besides the event. */
export interface RuleContext {
	readonly scope: RecipientsScope;
}

/**
 * Turns a host event into notifications: who gets one, of which type, with
 * which mail template and parameters.
 */
export interface NotificationRule<Payload = unknown> {
	/** The event type the rule listens to, `<module>.<entity>.<verb>`. */
	readonly event: string;
	/** The `NotificationType.key` of the notifications it creates. */
	readonly type: string;
	/** The mail template; without one, no mail is sent for this rule. */
	readonly template?: string;
	/** The user ids to notify. */
	// Method syntax, so `NotificationRule<P>` fits `NotificationRule<unknown>[]` (bivariant).
	to(
		event: EventEnvelope<Payload>,
		ctx: RuleContext,
	): readonly string[] | Promise<readonly string[]>;
	/** The values the title, body and mail template are rendered with. */
	params?(
		event: EventEnvelope<Payload>,
	): Readonly<Record<string, string | number | boolean | null>>;
}

/** Declares a rule: `rule('invoicing.invoice.overdue', { type, to, ... })`. */
export function rule<Payload = unknown>(
	event: string,
	spec: Omit<NotificationRule<Payload>, 'event'>,
): NotificationRule<Payload> {
	return { event, ...spec };
}
