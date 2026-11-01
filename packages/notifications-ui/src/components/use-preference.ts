import { useEffect, useState } from 'react';
import { useFetcher } from 'react-router';
import type { Channel, NotificationPreference } from '../model/types';
import type { SetResult } from '../server/preferences';

/**
 * One notification type's two switches, saved one change at a time: the
 * switch moves at once, and the server's answer wins (a failed change goes
 * back to what is saved and raises `failure`).
 */
export function useOptimisticPreference(preference: NotificationPreference) {
	const fetcher = useFetcher<SetResult>({
		key: `notification-preference:${preference.type}`,
	});
	const [choice, setChoice] = useState({
		inApp: preference.inApp,
		email: preference.email,
	});
	const [failure, setFailure] = useState(false);

	useEffect(() => {
		setChoice({ inApp: preference.inApp, email: preference.email });
	}, [preference.inApp, preference.email]);

	useEffect(() => {
		const result = fetcher.data;
		if (!result) return;
		setFailure(!result.ok);
		if (result.ok) {
			setChoice({
				inApp: result.preference.inApp,
				email: result.preference.email,
			});
		} else {
			setChoice({ inApp: preference.inApp, email: preference.email });
		}
	}, [fetcher.data, preference.inApp, preference.email]);

	const change = (channel: Channel, value: boolean) => {
		const next = { ...choice, [channel]: value };
		setChoice(next);
		setFailure(false);
		void fetcher.submit(
			{
				type: preference.type,
				inApp: String(next.inApp),
				email: String(next.email),
			},
			{ method: 'post' },
		);
	};

	return { choice, failure, change };
}
