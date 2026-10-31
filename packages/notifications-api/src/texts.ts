/** The key prefix of the generic template: a caller that passes a title and a body rather than a template. */
export const GENERIC_TEMPLATE = 'notifications.generic';

export type Texts = Readonly<Record<string, Readonly<Record<string, string>>>>;

/** The plugin's own texts: error codes, the generic template, the shared labels. */
export const baseTexts: Texts = {
	en: {
		'notifications.errors.unknown-type':
			'This notification type does not exist.',
		'notifications.errors.mandatory-type':
			'This notification cannot be switched off.',
		'notifications.errors.unknown-template':
			'This notification has no text to show.',
		'notifications.errors.invalid-cursor':
			'This page of notifications is no longer valid.',
		'notifications.errors.invalid-input': 'The request is not valid.',
		'notifications.errors.invalid-unsubscribe':
			'This unsubscribe link is not valid.',
		'notifications.errors.realtime-disabled':
			'Live notifications are not available.',
		'notifications.action.open': 'Open',
		[`${GENERIC_TEMPLATE}.title`]: '{{title}}',
		[`${GENERIC_TEMPLATE}.body`]: '{{body}}',
	},
	fr: {
		'notifications.errors.unknown-type':
			"Ce type de notification n'existe pas.",
		'notifications.errors.mandatory-type':
			'Cette notification ne peut pas être désactivée.',
		'notifications.errors.unknown-template':
			"Cette notification n'a pas de texte à afficher.",
		'notifications.errors.invalid-cursor':
			"Cette page de notifications n'est plus valide.",
		'notifications.errors.invalid-input': "La requête n'est pas valide.",
		'notifications.errors.invalid-unsubscribe':
			"Ce lien de désinscription n'est pas valide.",
		'notifications.errors.realtime-disabled':
			'Les notifications en direct ne sont pas disponibles.',
		'notifications.action.open': 'Ouvrir',
		[`${GENERIC_TEMPLATE}.title`]: '{{title}}',
		[`${GENERIC_TEMPLATE}.body`]: '{{body}}',
	},
};

/** Base texts, then the host's: the host's win for a key both define, in each locale. */
export function mergeTexts(host: Texts | undefined): Texts {
	const merged: Record<string, Record<string, string>> = {};
	for (const source of [baseTexts, host ?? {}]) {
		for (const [locale, entries] of Object.entries(source)) {
			merged[locale] = { ...merged[locale], ...entries };
		}
	}
	return merged;
}
