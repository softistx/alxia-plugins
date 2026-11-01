import { Alert, LinkButton, Notifications } from '@nxgt/material/components';
import { useEffect, useMemo, useState } from 'react';
import {
	useFetcher,
	useLocation,
	useResolvedPath,
	useRevalidator,
} from 'react-router';
import { appendNodes, markRead, toItem } from '../model/items';
import type { FeedData } from '../model/types';
import type { MarkResult } from '../server/feed';
import { useT } from './use-t';

/** The feed: the viewer's notifications, newest first, paged from the server. */
export function FeedScreen({ feed }: { feed: FeedData }) {
	const t = useT();
	const { pathname } = useLocation();
	const settings = useResolvedPath('../preferences', {
		relative: 'path',
	}).pathname;
	const [nodes, setNodes] = useState(feed.nodes);
	const [unread, setUnread] = useState(feed.unreadCount);
	const [page, setPage] = useState(feed.pageInfo);
	const pager = useFetcher<FeedData>();
	const writer = useFetcher<MarkResult>();
	const revalidator = useRevalidator();

	// A new first page (navigation, revalidation) replaces what was shown.
	useEffect(() => {
		setNodes(feed.nodes);
		setUnread(feed.unreadCount);
		setPage(feed.pageInfo);
	}, [feed]);

	useEffect(() => {
		const next = pager.data;
		if (!next) return;
		setNodes((all) => appendNodes(all, next.nodes));
		setPage(next.pageInfo);
	}, [pager.data]);

	// The write failed: the optimistic state is dropped for the server's.
	const failed = writer.data && !writer.data.ok;
	const failedRef = writer.data;
	useEffect(() => {
		if (failedRef && !failedRef.ok) void revalidator.revalidate();
	}, [failedRef, revalidator.revalidate]);

	const items = useMemo(() => nodes.map(toItem), [nodes]);

	const read = (ids: string[]) => {
		const result = markRead(nodes, new Set(ids), new Date().toISOString());
		setNodes(result.nodes);
		setUnread((count) => Math.max(0, count - result.changed));
		const body = new FormData();
		body.set('intent', 'read');
		for (const id of ids) body.append('id', id);
		void writer.submit(body, { method: 'post' });
	};

	const readAll = () => {
		setNodes(markRead(nodes, 'all', new Date().toISOString()).nodes);
		setUnread(0);
		void writer.submit({ intent: 'read-all' }, { method: 'post' });
	};

	return (
		<div className="flex flex-col gap-4">
			{failed ? <Alert variant="error" title={t('feed.actionFailed')} /> : null}
			<Notifications
				variant="panel"
				items={items}
				count={unread}
				onRead={(id) => read([id])}
				onReadAll={readAll}
				hasMore={page.hasNextPage}
				loadingMore={pager.state !== 'idle'}
				onLoadMore={() => {
					if (page.endCursor) {
						void pager.load(
							`${pathname}?after=${encodeURIComponent(page.endCursor)}`,
						);
					}
				}}
				footer={
					<LinkButton to={settings} variant="ghost">
						{t('feed.settings')}
					</LinkButton>
				}
			/>
		</div>
	);
}
