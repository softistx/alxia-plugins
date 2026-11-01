import type { FeedData } from '../model/types';
import { loadFeed, type MarkResult, markFeed } from './feed';
import type { RouteArgs } from './host';

/** Notifications the bell lists; the full feed pages through the rest. */
export const BELL_SIZE = 10;

export type BellData =
	| ({ readonly ok: true } & FeedData)
	| { readonly ok: false };

/**
 * The bell sits in the host's shell on every page, so a failure here must
 * never reach a route's error boundary: it answers `{ ok: false }` instead.
 */
export async function loadBell(args: RouteArgs): Promise<BellData> {
	try {
		const url = new URL(args.request.url);
		url.searchParams.delete('after');
		const feed = await loadFeed({ ...args, request: new Request(url) });
		return {
			ok: true,
			...feed,
			nodes: feed.nodes.slice(0, BELL_SIZE),
			pageInfo: { ...feed.pageInfo, hasNextPage: feed.totalCount > BELL_SIZE },
		};
	} catch {
		return { ok: false };
	}
}

export async function markBell(args: RouteArgs): Promise<MarkResult> {
	try {
		return await markFeed(args);
	} catch {
		return { ok: false, message: 'The notifications could not be updated.' };
	}
}
