import { type Dispatch, type SetStateAction, useEffect, useMemo } from 'react';
import {
	NotificationAddedDocument,
	UnreadCountChangedDocument,
} from '../graphql/documents';
import { prependNode } from '../model/items';
import type { NotificationNode } from '../model/types';
import { createSseSubscribe, type Subscribe } from './sse';

/**
 * Follows the two subscriptions: the unread count (its first event is the
 * current count, so a reconnect resumes) and each new notification, put first
 * in the list. Stops them on unmount or when the transport changes.
 */
export function useLiveBell(
	{
		subscribe,
		eventsUrl,
	}: { subscribe: Subscribe | undefined; eventsUrl: string },
	setCount: Dispatch<SetStateAction<number>>,
	setNodes: Dispatch<SetStateAction<NotificationNode[]>>,
): void {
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
	}, [start, setCount, setNodes]);
}
