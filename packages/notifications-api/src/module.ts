import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { defineModule } from '@alxia/modules';
import {
	NOTIFICATION_CREATED,
	type NotificationRule,
	type NotificationType,
	type Recipients,
} from '@softistx/notifications-contracts';
import { items, preferences } from './collections';
import { CODES } from './errors';
import { migrations } from './migrations';
import { createResolvers } from './resolvers';
import {
	DEFAULT_ROLES,
	defaultGrantsFor,
	PERMISSIONS,
	type RoleTiers,
} from './roles';
import {
	createService,
	type NotifyInput,
	type NotifyResult,
	type NotifyScope,
} from './service';
import { mergeTexts, type Texts } from './texts';

export interface NotificationsOptions {
	readonly ports: { readonly recipients: Recipients };
	/** The notification types of the host. */
	readonly types?: readonly NotificationType[];
	/**
	 * Rules turn host events into notifications. Accepted so a host's wiring
	 * does not change when they are enabled; the rules engine is a later slice
	 * and nothing reads them yet.
	 */
	readonly rules?: readonly NotificationRule[];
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

/** The surface other modules reach through `api`, when they list `notifications` in `dependsOn`. */
export interface NotificationsApi {
	/**
	 * Creates an in-app notification for one user, once per `{userId, type,
	 * eventId}`: a second call for the same triple returns `duplicate` and
	 * writes nothing. Honours the user's in-app preference (`muted`), except
	 * for mandatory types.
	 */
	notify(scope: NotifyScope, input: NotifyInput): Promise<NotifyResult>;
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
	const service = createService({
		recipients: options.ports.recipients,
		types: options.types ?? [],
		texts,
		now: options.now ?? (() => new Date()),
	});
	const api: NotificationsApi = { notify: service.notify };
	return defineModule({
		name: 'notifications',
		collections: {
			notifications_items: items,
			notifications_preferences: preferences,
		},
		typeDefs: [sdl()],
		resolvers: createResolvers(service),
		permissions: PERMISSIONS,
		defaultGrants: defaultGrantsFor(options.roles ?? DEFAULT_ROLES),
		codes: CODES,
		texts,
		migrations,
		emits: [NOTIFICATION_CREATED],
		api,
	});
}
