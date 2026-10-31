import { useEffect, useRef, useState } from 'react';
import { useFetcher } from 'react-router';
import { markRead } from '../model/items';
import type { NotificationNode } from '../model/types';
import type { BellData } from '../server/bell';
import type { MarkResult } from '../server/feed';

const noItems: NotificationNode[] = [];

/**
 * The bell's data: the latest notifications and the unread count, loaded from
 * the `bell` route, changed at once by a read (optimistic) and by the live
 * stream (`setNodes`, `setCount`), and read again when the server refuses a
 * write.
 */
export function useBellFeed(bellPath: string) {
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

	// A refused write: read the server's state again.
	const refused = writer.data && !writer.data.ok ? writer.data : undefined;
	useEffect(() => {
		if (refused) void load.current(bellPath);
	}, [refused, bellPath]);

	const write = (body: FormData | Record<string, string>) =>
		void writer.submit(body, {
			method: 'post',
			action: bellPath,
			defaultShouldRevalidate: false,
		});

	return {
		nodes,
		count,
		setNodes,
		setCount,
		loading: loader.state !== 'idle' && nodes.length === 0,
		failed: loader.data !== undefined && !loader.data.ok,
		retry: () => load.current(bellPath),
		markRead(id: string) {
			const result = markRead(nodes, new Set([id]), new Date().toISOString());
			setNodes(result.nodes);
			setCount((n) => Math.max(0, n - result.changed));
			const body = new FormData();
			body.set('intent', 'read');
			body.append('id', id);
			write(body);
		},
		markAllRead() {
			setNodes(markRead(nodes, 'all', new Date().toISOString()).nodes);
			setCount(0);
			write({ intent: 'read-all' });
		},
	};
}
