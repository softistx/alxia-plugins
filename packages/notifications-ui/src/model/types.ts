/** One notification as the `notifications` query returns it. */
export interface NotificationNode {
	readonly id: string;
	readonly type: string;
	readonly title: string;
	readonly body: string | null;
	readonly link: string | null;
	/** Null while unread. */
	readonly readAt: string | null;
	readonly createdAt: string;
}

export interface NotificationPage {
	readonly nodes: readonly NotificationNode[];
	readonly pageInfo: {
		readonly hasNextPage: boolean;
		readonly endCursor: string | null;
	};
	readonly totalCount: number;
}

/** What the feed route's loader hands the screen and the bell. */
export interface FeedData extends NotificationPage {
	readonly unreadCount: number;
}

export interface NotificationPreference {
	readonly type: string;
	readonly label: string;
	readonly inApp: boolean;
	readonly email: boolean;
	readonly mandatory: boolean;
}

/** The two channels a preference switches. */
export type Channel = 'inApp' | 'email';
