import { ErrorState } from '@nxgt/material/components';
import { useLoaderData, useRouteError } from 'react-router';
import { FeedScreen } from '../components/feed-screen';
import { RouteTitle } from '../components/route-title';
import { useT } from '../components/use-t';
import type { FeedData } from '../model/types';
import { loadFeed, markFeed } from '../server/feed';

export const handle = { title: <RouteTitle text="feed.title" /> };

export const loader = loadFeed;
export const action = markFeed;

/** A mark-read write never reloads the feed: the screen already shows its result. */
export function shouldRevalidate({
	formMethod,
	defaultShouldRevalidate,
}: {
	formMethod?: string | undefined;
	defaultShouldRevalidate: boolean;
}) {
	return formMethod && formMethod.toLowerCase() !== 'get'
		? false
		: defaultShouldRevalidate;
}

export default function Feed() {
	return <FeedScreen feed={useLoaderData<FeedData>()} />;
}

export function ErrorBoundary() {
	const t = useT();
	return <ErrorState error={useRouteError()} title={t('feed.loadFailed')} />;
}
