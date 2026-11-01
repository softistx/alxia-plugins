import { ErrorState } from '@nxgt/material/components';
import { useLoaderData, useRouteError } from 'react-router';
import { PreferencesScreen } from '../components/preferences-screen';
import { RouteTitle } from '../components/route-title';
import { useT } from '../components/use-t';
import type { NotificationPreference } from '../model/types';
import { loadPreferences, setPreference } from '../server/preferences';

export const handle = { title: <RouteTitle text="preferences.title" /> };

export const loader = loadPreferences;
export const action = setPreference;

/** A saved switch already shows its result: the list is not read again. */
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

export default function Preferences() {
	return (
		<PreferencesScreen
			preferences={useLoaderData<NotificationPreference[]>()}
		/>
	);
}

export function ErrorBoundary() {
	const t = useT();
	return <ErrorState error={useRouteError()} title={t('feed.loadFailed')} />;
}
