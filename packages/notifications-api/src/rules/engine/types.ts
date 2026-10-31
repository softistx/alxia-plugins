import type { TypedCollection } from '@nxgt/mongo';
import type {
	NotificationRule,
	NotificationType,
	Recipients,
} from '@softistx/notifications-contracts';
import type { deliveries } from '../../collections';
import type {
	NotificationsMongo,
	NotifyInput,
	NotifyResult,
} from '../../service';
import type { Texts } from '../../texts';
import type { MailsQueue, MailTemplate } from '../mail';

/** A rule of any payload. */
export type AnyRule = NotificationRule<unknown>;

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
