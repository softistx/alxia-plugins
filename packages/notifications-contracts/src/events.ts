import type { EventInput } from '@alxia/events';

/** The event reserved for each notification created; a later release adds realtime delivery and emits it; nothing does yet. */
export const NOTIFICATION_CREATED = 'notifications.notification.created';

/** JSON only, as `@alxia/events` requires: dates are ISO 8601 strings. */
export interface NotificationCreatedPayload {
	readonly notificationId: string;
	readonly userId: string;
	/** The `NotificationType.key`. */
	readonly type: string;
	readonly createdAt: string;
}

export type NotificationCreatedEvent =
	EventInput<NotificationCreatedPayload> & {
		readonly type: typeof NOTIFICATION_CREATED;
	};

/** The event to pass to `events.emit`, with the notification as its aggregate. */
export function notificationCreated(
	payload: NotificationCreatedPayload,
): NotificationCreatedEvent {
	return {
		type: NOTIFICATION_CREATED,
		aggregate: { type: 'notification', id: payload.notificationId },
		payload,
	};
}
