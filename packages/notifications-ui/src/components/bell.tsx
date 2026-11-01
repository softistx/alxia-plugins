import {
	LinkButton,
	type NotificationItem,
	Notifications,
} from '@nxgt/material/components';
import { useMemo } from 'react';
import { toItem } from '../model/items';
import type { Subscribe } from './sse';
import { useBellFeed } from './use-bell-feed';
import { useLiveBell } from './use-live-bell';
import { useT } from './use-t';

export interface NotificationsBellProps {
	/** The path of the `bell` route (`<base>/bell`) the bell reads and writes. */
	bellPath: string;
	/** The path of the full feed (`<base>/feed`), for the "View all" link. */
	feedPath: string;
	/** The host's subscription route. Default `/events`. */
	eventsUrl?: string;
	/** Replaces the SSE client, for a test or another transport. */
	subscribe?: Subscribe;
}

/**
 * The bell for the host's shell: the unread count (live, from the
 * subscription), the latest notifications in a popover, mark read, and a link
 * to the full feed. It never breaks the page: a failure shows the bell empty.
 */
export function NotificationsBell({
	bellPath,
	feedPath,
	eventsUrl = '/events',
	subscribe,
}: NotificationsBellProps) {
	const t = useT();
	const feed = useBellFeed(bellPath);
	useLiveBell({ subscribe, eventsUrl }, feed.setCount, feed.setNodes);
	const items: NotificationItem[] = useMemo(
		() => feed.nodes.map(toItem),
		[feed.nodes],
	);

	return (
		<Notifications
			variant="popover"
			items={items}
			count={feed.count}
			loading={feed.loading}
			{...(feed.failed ? { error: true, onRetry: feed.retry } : {})}
			groupByDay={false}
			searchable={false}
			onRead={feed.markRead}
			onReadAll={feed.markAllRead}
			footer={
				<LinkButton to={feedPath} variant="ghost">
					{t('bell.viewAll')}
				</LinkButton>
			}
		/>
	);
}
