import {
	PreferencesDocument,
	SetPreferenceDocument,
} from '../graphql/documents';
import type { NotificationPreference } from '../model/types';
import { attempt, hostOf, type RouteArgs, run, sessionOf } from './host';

export async function loadPreferences({
	context,
}: RouteArgs): Promise<NotificationPreference[]> {
	const host = hostOf(context);
	sessionOf(host);
	const result = await run<{
		notificationPreferences: NotificationPreference[];
	}>(host, PreferencesDocument);
	return result.notificationPreferences;
}

export type SetResult =
	| { readonly ok: true; readonly preference: NotificationPreference }
	| { readonly ok: false; readonly type: string; readonly message: string };

/** `type`, `inApp` and `email` ("true" / "false"): the new choice for one type. */
export async function setPreference({
	request,
	context,
}: RouteArgs): Promise<SetResult> {
	const host = hostOf(context);
	sessionOf(host);
	const form = await request.formData();
	const type = String(form.get('type') ?? '');
	const result = await attempt<{
		setNotificationPreference: NotificationPreference;
	}>(host, SetPreferenceDocument, {
		input: {
			type,
			inApp: form.get('inApp') === 'true',
			email: form.get('email') === 'true',
		},
	});
	return result.ok
		? { ok: true, preference: result.data.setNotificationPreference }
		: { ok: false, type, message: result.message };
}
