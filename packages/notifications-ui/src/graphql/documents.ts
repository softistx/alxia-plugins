/**
 * The plugin's GraphQL operations, as text. They match
 * `@softistx/notifications-contracts`' SDL; the host runs them through its own
 * `execute()` (loaders and actions) and, for the two subscriptions, through
 * its subscription proxy (`notificationSubscriptions`).
 */
const NODE = 'id type title body link readAt createdAt';

export const FeedDocument = /* GraphQL */ `
query NotificationFeed($first: Int, $after: String, $unreadOnly: Boolean) {
	notifications(first: $first, after: $after, unreadOnly: $unreadOnly) {
		nodes { ${NODE} }
		pageInfo { hasNextPage endCursor }
		totalCount
	}
	notificationUnreadCount
}`;

export const PreferencesDocument = /* GraphQL */ `
query NotificationPreferences {
	notificationPreferences { type label inApp email mandatory }
}`;

export const MarkReadDocument = /* GraphQL */ `
mutation MarkNotificationsRead($ids: [ID!]!) {
	markNotificationsRead(ids: $ids)
}`;

export const MarkAllReadDocument = /* GraphQL */ `
mutation MarkAllNotificationsRead {
	markAllNotificationsRead
}`;

export const SetPreferenceDocument = /* GraphQL */ `
mutation SetNotificationPreference($input: SetNotificationPreferenceInput!) {
	setNotificationPreference(input: $input) { type label inApp email mandatory }
}`;

export const UnsubscribeDocument = /* GraphQL */ `
mutation UnsubscribeNotifications($token: String!) {
	unsubscribeNotifications(token: $token)
}`;

export const UnreadCountChangedDocument = /* GraphQL */ `
subscription NotificationUnreadCountChanged {
	notificationUnreadCountChanged
}`;

export const NotificationAddedDocument = /* GraphQL */ `
subscription NotificationAdded {
	notificationAdded { ${NODE} }
}`;

/**
 * The subscriptions the bell starts, by operation name: spread them into the
 * host's `createSubscriptionProxy({ allow })` so the browser may start them.
 */
export const notificationSubscriptions = {
	NotificationUnreadCountChanged: UnreadCountChangedDocument,
	NotificationAdded: NotificationAddedDocument,
} as const;
