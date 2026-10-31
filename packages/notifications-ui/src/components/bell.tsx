import {
	LinkButton,
	type NotificationItem,
	Notifications,
} from '@nxgt/material/components';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFetcher } from 'react-router';
import {
	NotificationAddedDocument,
	UnreadCountChangedDocument,
} from '../graphql/documents';
import { markRead, prependNode, toItem } from '../model/items';
import type { NotificationNode } from '../model/types';
import type { BellData } from '../server/bell';
import type { MarkResult } from '../server/feed';
import { createSseSubscribe, type Subscribe } from './sse';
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

const noItems: NotificationNode[] = [];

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
	const loader = useFetcher<BellData>({
		key: `notifications-bell:${bellPath}`,
	});
	const writer = useFetcher<MarkResult>();
	const [nodes, setNodes] = useState(noItems);
	const [count, setCount] = useState(0);
	const load = useRef(loader.load);
	load.current = loader.load;

	useEffect(() => {
		void load.current(bellPath);
	}, [bellPath]);

	useEffect(() => {
		const data = loader.data;
		if (!data?.ok) return;
		setNodes([...data.nodes]);
		setCount(data.unreadCount);
	}, [loader.data]);

	const start = useMemo(
		() => subscribe ?? createSseSubscribe(eventsUrl),
		[subscribe, eventsUrl],
	);
	useEffect(() => {
		const stops = [
			start(
				{
					operationName: 'NotificationUnreadCountChanged',
					query: UnreadCountChangedDocument,
				},
				{
					next: (data) => {
						if (typeof data['notificationUnreadCountChanged'] === 'number') {
							setCount(data['notificationUnreadCountChanged']);
						}
					},
				},
			),
			start(
				{
					operationName: 'NotificationAdded',
					query: NotificationAddedDocument,
				},
				{
					next: (data) => {
						const node = data['notificationAdded'] as
							| NotificationNode
							| undefined;
						if (node) setNodes((all) => prependNode(all, node));
					},
				},
			),
		];
		return () => {
			for (const stop of stops) stop();
		};
	}, [start]);

	// A refused write: read the server's state again.
	const refused = writer.data && !writer.data.ok ? writer.data : undefined;
	useEffect(() => {
		if (refused) void load.current(bellPath);
	}, [refused, bellPath]);

	const items: NotificationItem[] = useMemo(() => nodes.map(toItem), [nodes]);
	const write = (body: FormData | Record<string, string>) =>
		void writer.submit(body, {
			method: 'post',
			action: bellPath,
			defaultShouldRevalidate: false,
		});

	return (
		<Notifications
			variant="popover"
			items={items}
			count={count}
			loading={loader.state !== 'idle' && nodes.length === 0}
			{...(loader.data && !loader.data.ok
				? { error: true, onRetry: () => load.current(bellPath) }
				: {})}
			groupByDay={false}
			searchable={false}
			onRead={(id) => {
				const result = markRead(nodes, new Set([id]), new Date().toISOString());
				setNodes(result.nodes);
				setCount((n) => Math.max(0, n - result.changed));
				const body = new FormData();
				body.set('intent', 'read');
				body.append('id', id);
				write(body);
			}}
			onReadAll={() => {
				setNodes(markRead(nodes, 'all', new Date().toISOString()).nodes);
				setCount(0);
				write({ intent: 'read-all' });
			}}
			footer={
				<LinkButton to={feedPath} variant="ghost">
					{t('bell.viewAll')}
				</LinkButton>
			}
		/>
	);
}
