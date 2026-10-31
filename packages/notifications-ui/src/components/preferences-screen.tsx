import {
	Alert,
	Card,
	CardContent,
	EmptyState,
	Switch,
	Typography,
} from '@nxgt/material/components';
import type { NotificationPreference } from '../model/types';
import { useOptimisticPreference } from './use-preference';
import { useT } from './use-t';

/** One notification type: its two channel switches, saved one change at a time. */
function PreferenceCard({
	preference,
}: {
	preference: NotificationPreference;
}) {
	const t = useT();
	const { choice, failure, change } = useOptimisticPreference(preference);

	return (
		<Card>
			<CardContent>
				<fieldset className="flex flex-col gap-3 border-0 p-0">
					<legend className="mb-1">
						<Typography variant="title-md" emphasized>
							{preference.label}
						</Typography>
					</legend>
					{preference.mandatory ? (
						<Typography variant="body-sm" className="text-muted-foreground">
							{t('preferences.mandatory')}
						</Typography>
					) : null}
					<Switch
						label={t('preferences.inApp')}
						checked={choice.inApp}
						disabled={preference.mandatory}
						onCheckedChange={(value) => change('inApp', value)}
					/>
					<Switch
						label={t('preferences.email')}
						checked={choice.email}
						disabled={preference.mandatory}
						onCheckedChange={(value) => change('email', value)}
					/>
					{failure ? (
						<Alert
							variant="error"
							title={t('preferences.saveFailed', { label: preference.label })}
						/>
					) : null}
				</fieldset>
			</CardContent>
		</Card>
	);
}

/** The viewer's choice of channels, per notification type. */
export function PreferencesScreen({
	preferences,
}: {
	preferences: readonly NotificationPreference[];
}) {
	const t = useT();
	if (preferences.length === 0) {
		return (
			<EmptyState
				title={t('preferences.emptyTitle')}
				description={t('preferences.emptyDescription')}
			/>
		);
	}
	return (
		<div className="flex flex-col gap-6">
			<Typography variant="body-md" className="text-muted-foreground">
				{t('preferences.description')}
			</Typography>
			<ul className="flex list-none flex-col gap-4 p-0" data-density="calm">
				{preferences.map((preference) => (
					<li key={preference.type}>
						<PreferenceCard preference={preference} />
					</li>
				))}
			</ul>
		</div>
	);
}
