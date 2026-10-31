import { UnsubscribeDocument } from '../graphql/documents';
import { attempt, hostOf, type RouteArgs } from './host';

export type UnsubscribeResult =
	| { readonly status: 'done' }
	| { readonly status: 'failed' }
	| { readonly status: 'missing-token' };

/**
 * The public page asks for a click before it unsubscribes: a mail scanner that
 * opens the link must not unsubscribe anyone. The signed token in the URL is
 * the credential; there is no session.
 */
export async function unsubscribe({
	request,
	context,
}: RouteArgs): Promise<UnsubscribeResult> {
	const token = new URL(request.url).searchParams.get('token');
	if (!token) return { status: 'missing-token' };
	const result = await attempt<{ unsubscribeNotifications: boolean }>(
		hostOf(context),
		UnsubscribeDocument,
		{ token },
	);
	return result.ok && result.data.unsubscribeNotifications
		? { status: 'done' }
		: { status: 'failed' };
}

/** What the page knows before the click: whether the link carries a token. */
export function hasToken({ request }: Pick<RouteArgs, 'request'>): {
	token: boolean;
} {
	return { token: new URL(request.url).searchParams.has('token') };
}
