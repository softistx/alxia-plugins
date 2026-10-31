import {
	FeedDocument,
	MarkAllReadDocument,
	MarkReadDocument,
} from '../graphql/documents';
import type { FeedData, NotificationPage } from '../model/types';
import { attempt, hostOf, type RouteArgs, run, sessionOf } from './host';

/** Notifications per page. */
export const PAGE_SIZE = 20;

interface FeedResult {
	notifications: NotificationPage;
	notificationUnreadCount: number;
}

/** One page of the viewer's feed, from the `after` cursor of the URL. */
export async function loadFeed({
	request,
	context,
}: RouteArgs): Promise<FeedData> {
	const host = hostOf(context);
	sessionOf(host);
	const params = new URL(request.url).searchParams;
	const result = await run<FeedResult>(host, FeedDocument, {
		first: PAGE_SIZE,
		after: params.get('after'),
		unreadOnly: params.get('unread') === '1',
	});
	return {
		...result.notifications,
		unreadCount: result.notificationUnreadCount,
	};
}

export type MarkResult =
	| { readonly ok: true; readonly changed: number }
	| { readonly ok: false; readonly message: string };

/** `intent=read` with `id`s, or `intent=read-all`. */
export async function markFeed({
	request,
	context,
}: RouteArgs): Promise<MarkResult> {
	const host = hostOf(context);
	sessionOf(host);
	const form = await request.formData();
	const intent = form.get('intent');
	if (intent === 'read-all') {
		const result = await attempt<{ markAllNotificationsRead: number }>(
			host,
			MarkAllReadDocument,
		);
		return result.ok
			? { ok: true, changed: result.data.markAllNotificationsRead }
			: { ok: false, message: result.message };
	}
	if (intent === 'read') {
		const ids = form
			.getAll('id')
			.filter((id): id is string => typeof id === 'string');
		if (ids.length === 0)
			return { ok: false, message: 'No notification given.' };
		const result = await attempt<{ markNotificationsRead: number }>(
			host,
			MarkReadDocument,
			{ ids },
		);
		return result.ok
			? { ok: true, changed: result.data.markNotificationsRead }
			: { ok: false, message: result.message };
	}
	return { ok: false, message: 'Unknown intent.' };
}
