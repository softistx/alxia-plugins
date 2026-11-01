import { AuthCard, Button } from '@nxgt/material/components';
import { Form, useNavigation } from 'react-router';
import type { UnsubscribeResult } from '../server/unsubscribe';
import { useT } from './use-t';

/** The public one-click unsubscribe page: a click confirms, the token proves it. */
export function UnsubscribeScreen({
	hasToken,
	result,
}: {
	hasToken: boolean;
	result?: UnsubscribeResult | undefined;
}) {
	const t = useT();
	const navigation = useNavigation();
	if (result?.status === 'done') {
		return (
			<AuthCard
				title={t('unsubscribe.doneTitle')}
				description={t('unsubscribe.doneDescription')}
				focusTitle
			>
				{null}
			</AuthCard>
		);
	}
	const notice =
		result?.status === 'failed'
			? t('unsubscribe.failed')
			: hasToken
				? undefined
				: t('unsubscribe.missingToken');
	return (
		<AuthCard
			title={t('unsubscribe.title')}
			description={t('unsubscribe.description')}
			{...(notice ? { notice, noticeTone: 'error' as const } : {})}
		>
			<Form method="post" className="flex flex-col gap-4">
				<Button
					type="submit"
					disabled={!hasToken}
					loading={navigation.state === 'submitting'}
				>
					{t('unsubscribe.confirm')}
				</Button>
			</Form>
		</AuthCard>
	);
}
