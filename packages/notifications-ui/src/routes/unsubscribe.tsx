import { useActionData, useLoaderData } from 'react-router';
import { UnsubscribeScreen } from '../components/unsubscribe-screen';
import {
	hasToken,
	type UnsubscribeResult,
	unsubscribe,
} from '../server/unsubscribe';

/** Public: no session is needed, the signed token in the URL is the credential. */
export const loader = hasToken;
export const action = unsubscribe;

export default function Unsubscribe() {
	const { token } = useLoaderData<{ token: boolean }>();
	return (
		<UnsubscribeScreen
			hasToken={token}
			result={useActionData<UnsubscribeResult>()}
		/>
	);
}
